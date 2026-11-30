package com.vmarket.order;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;

import java.util.function.Predicate;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import com.vmarket.order.controller.InternalReturnController;
import com.vmarket.order.controller.OutboxAdminController;
import com.vmarket.order.event.OutboxRecovery;
import com.vmarket.order.repository.OrderRepository;
import com.vmarket.order.repository.OrderReturnRepository;
import com.vmarket.order.stats.ShopOrderRow;
import org.springframework.web.bind.annotation.RestController;

/**
 * Kiểm thử tuân thủ kiến trúc của Order Service (arc42 §8.9).
 *
 * <p>Đọc bytecode của com.vmarket.order (không đọc test) và kiểm tra sáu quy tắc. Ba phụ
 * thuộc chéo tầng đang có trong mã được khai báo là ngoại lệ (R15); mọi phụ thuộc chéo mới
 * ngoài danh sách sẽ làm test đỏ.
 */
class ArchitectureConformanceTest {

	private static final String BASE = "com.vmarket.order";

	/** Bytecode của Order Service, không gồm lớp test; đọc một lần cho cả sáu quy tắc. */
	private static final JavaClasses CLASSES = new ClassFileImporter()
			.withImportOption(new ImportOption.DoNotIncludeTests())
			.importPackages(BASE);

	@Test
	@DisplayName("1. Phân tầng: không gọi ngược lên tầng trên")
	void layersAreRespected() {
		layers.check(CLASSES);
	}

	@Test
	@DisplayName("2. Controller không gọi thẳng repository")
	void controllersDoNotUseRepositoriesDirectly() {
		controllersDoNotUseRepositories.check(CLASSES);
	}

	@Test
	@DisplayName("3. Entity không phụ thuộc tầng trên")
	void entityPackageIsIndependent() {
		entityIsIndependent.check(CLASSES);
	}

	@Test
	@DisplayName("4. Không import mã của service khác")
	void noCodeFromOtherServices() {
		noOtherServiceCode.check(CLASSES);
	}

	@Test
	@DisplayName("5. *ServiceClient nằm trong package client")
	void serviceClientsLiveInClientPackage() {
		clientsLiveInClientPackage.check(CLASSES);
	}

	@Test
	@DisplayName("6. @RestController có tên kết thúc bằng Controller")
	void restControllersEndWithController() {
		restControllersNamedController.check(CLASSES);
	}

	/** Điểm vào: controller HTTP, bộ lọc bảo mật và consumer nhận sự kiện RabbitMQ. */
	private static boolean isEntry(JavaClass c) {
		String p = c.getPackageName();
		String n = c.getSimpleName();
		return p.startsWith(BASE + ".controller") || p.startsWith(BASE + ".security")
				|| p.startsWith(BASE + ".web") || n.endsWith("Controller") || n.endsWith("Consumer");
	}

	private static boolean isRepository(JavaClass c) {
		return c.getPackageName().startsWith(BASE) && c.getSimpleName().endsWith("Repository");
	}

	private static boolean isDomain(JavaClass c) {
		return c.getPackageName().startsWith(BASE + ".entity")
				|| c.getName().startsWith(BASE + ".event.OutboxEvent");
	}

	private static boolean inPackage(JavaClass c, String... subs) {
		for (String s : subs) {
			if (c.getPackageName().startsWith(BASE + "." + s)) {
				return true;
			}
		}
		return false;
	}

	private static DescribedPredicate<JavaClass> describe(String text, Predicate<JavaClass> p) {
		return DescribedPredicate.describe(text, p::test);
	}

	/** Quy tắc 1: phân tầng Điểm vào → Nghiệp vụ → Tích hợp → Truy cập dữ liệu → Miền. */
	static final ArchRule layers = layeredArchitecture().consideringOnlyDependenciesInLayers()
			.layer("Entry").definedBy(describe("controller, security, web, *Controller, *Consumer",
					ArchitectureConformanceTest::isEntry))
			.layer("Business").definedBy(describe("service, delivery, stats",
					c -> !isEntry(c) && !isRepository(c) && inPackage(c, "service", "delivery", "stats")))
			.layer("Integration").definedBy(describe("client, event",
					c -> !isEntry(c) && !isRepository(c) && !isDomain(c) && inPackage(c, "client", "event")))
			.layer("DataAccess").definedBy(describe("*Repository", ArchitectureConformanceTest::isRepository))
			.layer("Domain").definedBy(describe("entity, OutboxEvent", ArchitectureConformanceTest::isDomain))
			.whereLayer("Entry").mayNotBeAccessedByAnyLayer()
			.whereLayer("Business").mayOnlyBeAccessedByLayers("Entry")
			.whereLayer("Integration").mayOnlyBeAccessedByLayers("Business")
			.whereLayer("DataAccess").mayOnlyBeAccessedByLayers("Business", "Integration")
			.whereLayer("Domain").mayOnlyBeAccessedByLayers("Entry", "Business", "Integration", "DataAccess")
			// Ngoại lệ đã biết (R15)
			.ignoreDependency(OrderRepository.class, ShopOrderRow.class)
			.ignoreDependency(InternalReturnController.class, OrderReturnRepository.class)
			.ignoreDependency(describe("OutboxAdminController",
					c -> c.getName().equals(OutboxAdminController.class.getName())),
					describe("OutboxRecovery (kể cả kiểu lồng)",
							c -> c.getName().startsWith(OutboxRecovery.class.getName())));

	/** Quy tắc 2: controller không gọi thẳng repository. */
	static final ArchRule controllersDoNotUseRepositories = noClasses()
			.that().haveSimpleNameEndingWith("Controller")
			.and().doNotHaveFullyQualifiedName(InternalReturnController.class.getName())
			.should().dependOnClassesThat().haveSimpleNameEndingWith("Repository");

	/** Quy tắc 3: tầng miền không phụ thuộc các tầng trên. */
	static final ArchRule entityIsIndependent = noClasses()
			.that().resideInAPackage(BASE + ".entity..")
			.should().dependOnClassesThat().resideInAnyPackage(BASE + ".controller..", BASE + ".service..",
					BASE + ".client..", BASE + ".event..", BASE + ".delivery..", BASE + ".stats..",
					BASE + ".repository..");

	/** Quy tắc 4: database-per-service, Order không import mã của service khác. */
	static final ArchRule noOtherServiceCode = noClasses()
			.that().resideInAPackage(BASE + "..")
			.should().dependOnClassesThat().resideInAnyPackage("com.vmarket.auth..", "com.vmarket.user..",
					"com.vmarket.shop..", "com.vmarket.product..", "com.vmarket.cart..", "com.vmarket.payment..",
					"com.vmarket.delivery..", "com.vmarket.review..", "com.vmarket.notification..",
					"com.vmarket.gateway..");

	/** Quy tắc 5: lớp gọi service khác (*ServiceClient) nằm trong package client. */
	static final ArchRule clientsLiveInClientPackage = classes()
			.that().haveSimpleNameEndingWith("ServiceClient")
			.should().resideInAPackage(BASE + ".client..");

	/** Quy tắc 6: mọi @RestController có tên kết thúc bằng Controller. */
	static final ArchRule restControllersNamedController = classes()
			.that().areAnnotatedWith(RestController.class)
			.should().haveSimpleNameEndingWith("Controller");
}
