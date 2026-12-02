package com.vmarket.gateway.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.util.Map;

import jakarta.servlet.RequestDispatcher;

import org.junit.jupiter.api.Test;
import org.springframework.boot.webmvc.error.DefaultErrorAttributes;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.client.ResourceAccessException;

class GatewayErrorControllerTest {
	private final GatewayErrorController controller = new GatewayErrorController(new DefaultErrorAttributes());

	private static MockHttpServletRequest failed(int status, Throwable error) {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/error");
		request.setAttribute(RequestDispatcher.ERROR_STATUS_CODE, status);
		request.setAttribute(RequestDispatcher.ERROR_REQUEST_URI, "/api/ai/search");
		if (error != null) request.setAttribute(RequestDispatcher.ERROR_EXCEPTION, error);
		return request;
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> error(ResponseEntity<Map<String, Object>> response) {
		return (Map<String, Object>) response.getBody().get("error");
	}

	@Test
	void unreachableUpstreamIsServiceUnavailableInTheProjectEnvelope() {
		ResponseEntity<Map<String, Object>> response = controller.error(failed(500,
				new ResourceAccessException("I/O error", new ConnectException("Connection refused"))));

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
		assertThat(error(response)).containsEntry("code", "SERVICE_UNAVAILABLE");
		assertThat(response.getBody()).containsEntry("path", "/api/ai/search").containsEntry("status", 503);
	}

	@Test
	void upstreamTimeoutIsGatewayTimeout() {
		ResponseEntity<Map<String, Object>> response = controller.error(failed(500,
				new ResourceAccessException("I/O error", new SocketTimeoutException("Read timed out"))));

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
		assertThat(error(response)).containsEntry("code", "UPSTREAM_TIMEOUT");
	}

	@Test
	void otherFailuresNeverLeakExceptionDetails() {
		ResponseEntity<Map<String, Object>> response = controller.error(
				failed(500, new IllegalStateException("secret internals at com.vmarket.X")));

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
		assertThat(error(response)).containsEntry("code", "INTERNAL_ERROR");
		assertThat(response.getBody().toString()).doesNotContain("secret").doesNotContain("trace");
	}

	@Test
	void directRequestToErrorPathIsNotFound() {
		ResponseEntity<Map<String, Object>> response = controller.error(new MockHttpServletRequest("GET", "/error"));

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(error(response)).containsEntry("code", "NOT_FOUND");
	}

	@Test
	void statusCodesKeepMatchingCodes() {
		assertThat(error(controller.error(failed(401, null)))).containsEntry("code", "UNAUTHORIZED");
		assertThat(error(controller.error(failed(403, null)))).containsEntry("code", "FORBIDDEN");
		assertThat(error(controller.error(failed(429, null)))).containsEntry("code", "RATE_LIMITED");
		ResponseEntity<Map<String, Object>> badGateway = controller.error(failed(502, null));
		assertThat(badGateway.getStatusCode()).isEqualTo(HttpStatus.BAD_GATEWAY);
		assertThat(error(badGateway)).containsEntry("code", "INTERNAL_ERROR");
	}

	@Test
	void unknownRouteKeepsItsStatus() {
		ResponseEntity<Map<String, Object>> response = controller.error(failed(404, null));

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(error(response)).containsEntry("code", "NOT_FOUND");
	}
}
