package com.vmarket.order.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.vmarket.order.entity.CheckoutAttempt;
import jakarta.persistence.LockModeType;

public interface CheckoutAttemptRepository extends JpaRepository<CheckoutAttempt, CheckoutAttempt.Key> {
    @Modifying
    @Query(value = """
            insert into checkout_attempts (user_id, checkout_key, vnpay_unavailable)
            values (:userId, :checkoutKey, false) on conflict do nothing
            """, nativeQuery = true)
    void ensureExists(@Param("userId") String userId, @Param("checkoutKey") String checkoutKey);

    @Override
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<CheckoutAttempt> findById(CheckoutAttempt.Key key);
}
