package com.vmarket.order.client;

import com.vmarket.order.exception.ApiException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Slf4j
public class PaymentServiceClient {
    private final RestClient restClient;

    public PaymentServiceClient(RestClient restClient) {
        this.restClient = restClient;
    }

    public void requireVnpayEnabled(String bearerToken) {
        try {
            Methods methods = restClient.get()
                    .uri("/api/payments/methods")
                    .header("Authorization", bearerToken)
                    .retrieve()
                    .body(Methods.class);
            if (methods != null && methods.vnpayEnabled()) {
                return;
            }
        } catch (RestClientException failure) {
            log.warn("Không kiểm tra được phương thức thanh toán: {}",
                    failure.getClass().getSimpleName());
        }
        throw ApiException.unavailable(
                "VNPAY_UNAVAILABLE", "VNPay hiện không khả dụng. Vui lòng chọn COD hoặc thử lại sau.");
    }

    private record Methods(boolean vnpayEnabled) {}
}
