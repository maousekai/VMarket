package com.vmarket.delivery;

import static org.assertj.core.api.Assertions.assertThat;

import com.vmarket.delivery.domain.Assignment;
import com.vmarket.delivery.domain.DeliveryStatus;
import com.vmarket.delivery.repository.DeliveryRepository;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.OffsetDateTime;
import java.util.UUID;

class DeliveryOutboxMigrationTest {
    @Test
    void existingPendingEventsSurviveUpgradeAndNewEventsGetRetryDefaults() throws Exception {
        String url =
                "jdbc:h2:mem:outbox-upgrade-"
                        + UUID.randomUUID()
                        + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        Flyway.configure().dataSource(url, "sa", "").target("1").load().migrate();
        var jdbc = new JdbcTemplate(new DriverManagerDataSource(url, "sa", ""));
        var repo = new DeliveryRepository(jdbc);
        var a = new Assignment();
        a.setId(UUID.randomUUID().toString());
        a.setOrderId("order-upgrade");
        a.setBuyerId("buyer");
        a.setStatus(DeliveryStatus.WAITING_ASSIGNMENT);
        a.setAttempt(1);
        a.setPaymentMethod("COD");
        a.setCodAmount(1000);
        a.setProvince("province");
        a.setDistrict("district");
        a.setOrderSnapshot("{}");
        // Chen bang SQL cua schema V1 (repo.insert dung cot cua ban moi nhat).
        jdbc.update(
                "insert into delivery_assignments(id, order_id, buyer_id, status, attempt,"
                        + " payment_method, cod_amount, province, district, order_snapshot, version,"
                        + " created_at, updated_at) values (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 0,"
                        + " CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                a.getId(),
                a.getOrderId(),
                a.getBuyerId(),
                a.getStatus().name(),
                a.getPaymentMethod(),
                a.getCodAmount(),
                a.getProvince(),
                a.getDistrict(),
                a.getOrderSnapshot());
        // Review PR 68 lan 2: snapshot lay hang cu co thong tin ngan hang; don cu chi co phuong.
        jdbc.update(
                "insert into delivery_handoffs (assignment_id, shop_id, seller_id, pickup_snapshot,"
                        + " created_at) values (?, 'shop-1', 'seller-1', ?, CURRENT_TIMESTAMP)",
                a.getId(),
                "{\"id\":\"shop-1\",\"name\":\"Shop\",\"phone\":\"0901\",\"ownerId\":\"seller-1\","
                        + "\"bankAccountNumber\":\"999\",\"email\":\"s@x.vn\",\"streetAddress\":\"1 A\"}");
        jdbc.update(
                "insert into delivery_assignments (id, order_id, buyer_id, status, attempt,"
                        + " payment_method, cod_amount, province, district, order_snapshot,"
                        + " created_at, updated_at) values ('a-ward', 'o-ward', 'b-1',"
                        + " 'WAITING_ASSIGNMENT', 1, 'COD', 0, 'da nang', '', ?, CURRENT_TIMESTAMP,"
                        + " CURRENT_TIMESTAMP)",
                "{\"ward\":\"Phường Hòa Cường\"}");
        repo.outbox(a, "DeliveryAssigned", "{\"pending\":true}");
        jdbc.update(
                "update delivery_assignments set version=9, province=?, district=?",
                "TP. Đà Nẵng",
                "Quận Hải Châu");
        jdbc.update(
                "insert into route_logs (id,assignment_id,sequence,latitude,longitude,recorded_at)"
                        + " values ('old-point',?,7,16,108,CURRENT_TIMESTAMP)",
                a.getId());
        jdbc.update(
                "insert into shippers (id, provision_key, name, phone, province, district, active, created_at)"
                        + " values ('s-empty', 'k-empty', 'Shipper Empty', '0900000000', 'da nang', '', true, CURRENT_TIMESTAMP)");
        jdbc.update(
                "insert into delivery_assignments (id, order_id, buyer_id, status, attempt, payment_method, cod_amount, province, district, order_snapshot, created_at, updated_at)"
                        + " values ('a-empty', 'o-empty', 'b-1', 'WAITING_ASSIGNMENT', 1, 'COD', 0, 'da nang', '', '{}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)");
        var flyway = Flyway.configure().dataSource(url, "sa", "").load();
        flyway.migrate();
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("10");
        String pickup = jdbc.queryForObject("select pickup_snapshot from delivery_handoffs", String.class);
        assertThat(pickup).contains("Shop", "0901", "1 A").doesNotContain("999", "s@x.vn", "ownerId");
        assertThat(jdbc.queryForObject("select district from delivery_assignments where id='a-ward'", String.class))
                .isEqualTo("hai chau");
        assertThat(jdbc.queryForObject("select ward from delivery_assignments where id='a-ward'", String.class))
                .isEqualTo("Phường Hòa Cường");
        try (var c = new DriverManagerDataSource(url, "sa", "").getConnection()) {
            assertThat(columnIsNullable(c, "shippers", "district")).isTrue();
            assertThat(columnIsNullable(c, "delivery_assignments", "district")).isTrue();
            assertThat(columnIsNullable(c, "shippers", "province")).isFalse();
            assertThat(columnIsNullable(c, "delivery_assignments", "province")).isFalse();
        }
        assertThat(jdbc.queryForObject("select district from shippers where id='s-empty'", String.class)).isNull();
        assertThat(jdbc.queryForObject("select district from delivery_assignments where id='a-empty'", String.class)).isNull();
        assertThat(jdbc.queryForObject("select payload from delivery_outbox", String.class))
                .isEqualTo("{\"pending\":true}");
        assertThat(jdbc.queryForObject("select retry_attempts from delivery_outbox", Integer.class))
                .isZero();
        assertThat(
                        jdbc.queryForObject(
                                "select next_attempt_at from delivery_outbox",
                                OffsetDateTime.class))
                .isNotNull();
        var upgraded = repo.find(a.getId(), false);
        assertThat(upgraded.getVersion()).isEqualTo(9);
        assertThat(upgraded.getTrackingSequence()).isEqualTo(9);
        assertThat(upgraded.getLocationSequence()).isEqualTo(7);
        assertThat(upgraded.getProvince()).isEqualTo("da nang");
        assertThat(upgraded.getDistrict()).isEqualTo("hai chau");
        repo.outbox(a, "DeliveryStatusChanged", "{}");
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from delivery_outbox where retry_attempts=0 and"
                                        + " next_attempt_at<=CURRENT_TIMESTAMP",
                                Integer.class))
                .isEqualTo(2);
    }

    private static boolean columnIsNullable(java.sql.Connection c, String table, String column)
            throws Exception {
        var meta = c.getMetaData();
        for (String t : new String[] {table, table.toUpperCase()}) {
            for (String col : new String[] {column, column.toUpperCase()}) {
                try (var rs = meta.getColumns(null, null, t, col)) {
                    if (rs.next()) {
                        return rs.getInt("NULLABLE") == java.sql.DatabaseMetaData.columnNullable;
                    }
                }
            }
        }
        throw new IllegalStateException("Không tìm thấy cột " + table + "." + column);
    }
}
