package com.vmarket.payment.controller;

import com.vmarket.payment.dto.*;
import com.vmarket.payment.entity.RefundRequest;
import com.vmarket.payment.service.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import lombok.RequiredArgsConstructor;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
@Validated
public class PaymentController {
    private final PaymentService service;
    private final PaymentStore store;

    @GetMapping("/methods")
    public ResponseEntity<Map<String, Boolean>> methods() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(Map.of("vnpayEnabled", service.vnpayEnabled()));
    }

    @PostMapping
    public PaymentResponse create(
            @AuthenticationPrincipal String buyer,
            @RequestHeader("Authorization") String token,
            @Valid @RequestBody PaymentRequests.Create request) {
        return service.create(buyer, token, request.orderId());
    }

    @GetMapping
    public List<PaymentResponse> list(
            @AuthenticationPrincipal String buyer,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return store.list(buyer, page, size);
    }

    /** Giao dịch của một đơn (trang chi tiết đơn / màn thanh toán). */
    @GetMapping("/orders/{orderId}")
    public PaymentResponse byOrder(
            @AuthenticationPrincipal String buyer, @PathVariable String orderId) {
        return store.ownByOrder(buyer, orderId);
    }

    /** Các khoản hoàn tiền của giao dịch (huỷ đơn đã trả tiền, trả hàng được chấp nhận). */
    @GetMapping("/{id}/refunds")
    public List<RefundResponse> refunds(
            @AuthenticationPrincipal String buyer, @PathVariable Long id) {
        return store.ownRefunds(buyer, id);
    }

    @GetMapping("/{id}")
    public PaymentResponse own(@AuthenticationPrincipal String buyer, @PathVariable Long id) {
        return store.own(buyer, id);
    }

    @GetMapping("/webhooks/vnpay")
    public Map<String, String> ipn(@RequestParam Map<String, String> params) {
        return service.ipn(params);
    }

    @GetMapping("/vnpay/return")
    public PaymentResponse vnpayReturn(
            @AuthenticationPrincipal String buyer, @RequestParam Map<String, String> params) {
        return service.vnpayReturn(buyer, params);
    }

    @GetMapping("/admin/refunds")
    public List<RefundRequest> refunds(
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return store.pendingRefunds(page, size);
    }

    @GetMapping("/admin/reconciliations")
    public List<PaymentResponse> reconciliations(
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return store.reconciliations(page, size);
    }

    // Admin checks accepted return/cancellation evidence, then records the manual refund workflow.
    @PostMapping("/admin/{id}/refunds")
    public RefundRequest refund(
            @PathVariable Long id, @Valid @RequestBody PaymentRequests.Refund request) {
        return store.requestRefund(id, request.reason());
    }

    @PutMapping("/admin/refunds/{id}/confirm")
    public RefundRequest confirm(
            @AuthenticationPrincipal String admin,
            @PathVariable String id,
            @Valid @RequestBody PaymentRequests.Confirm request) {
        return store.confirm(id, admin, request.transferReference());
    }
}
