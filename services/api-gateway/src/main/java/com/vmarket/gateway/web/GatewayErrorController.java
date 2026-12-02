package com.vmarket.gateway.web;

import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.net.http.HttpTimeoutException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.webmvc.error.ErrorAttributes;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.ServletWebRequest;

/**
 * Loi do chinh gateway sinh ra (khong phai phan hoi cua service phia sau) cung theo khuon
 * {@code {"error": {"code", "message"}}} nhu moi service, thay cho JSON mac dinh cua Spring.
 * Service phia sau khong ket noi duoc (vd ai-search-service dang tat) tra 503 thay vi 500, de
 * client biet nen dung che do du phong. Khong bao gio tra stack trace.
 */
@RestController
public class GatewayErrorController implements ErrorController {
	private static final Logger log = LoggerFactory.getLogger(GatewayErrorController.class);

	private final ErrorAttributes errorAttributes;

	public GatewayErrorController(ErrorAttributes errorAttributes) {
		this.errorAttributes = errorAttributes;
	}

	@RequestMapping("${server.error.path:${error.path:/error}}")
	public ResponseEntity<Map<String, Object>> error(HttpServletRequest request) {
		// Goi thang /error (khong phai luong xu ly loi cua servlet): coi nhu khong ton tai, khong ghi log.
		if (request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE) == null) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
					.body(Map.of("error", Map.of("code", "NOT_FOUND", "message", "Không tìm thấy tài nguyên.")));
		}
		Throwable error = errorAttributes.getError(new ServletWebRequest(request));
		Object uri = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
		String path = uri == null ? request.getRequestURI() : uri.toString();
		Resolved resolved = resolve(error, statusOf(request));
		if (resolved.status().is5xxServerError()) {
			log.warn("gateway error {} on {}: {}", resolved.code(),
					path.length() > 200 ? path.substring(0, 200) : path,
					error == null ? "-" : error.getClass().getSimpleName());
			log.debug("gateway error detail", error);
		}
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", resolved.status().value());
		body.put("error", Map.of("code", resolved.code(), "message", resolved.message()));
		body.put("path", path);
		return ResponseEntity.status(resolved.status()).contentType(MediaType.APPLICATION_JSON).body(body);
	}

	record Resolved(HttpStatus status, String code, String message) {
	}

	static Resolved resolve(Throwable error, HttpStatus status) {
		for (Throwable cause = error; cause != null; cause = cause.getCause() == cause ? null : cause.getCause()) {
			// Moi kieu timeout (ke ca connect timeout) deu la 504: upstream co the van song nhung cham.
			if (cause instanceof SocketTimeoutException || cause instanceof HttpTimeoutException) {
				return new Resolved(HttpStatus.GATEWAY_TIMEOUT, "UPSTREAM_TIMEOUT",
						"Dịch vụ phản hồi quá lâu. Vui lòng thử lại sau.");
			}
			if (cause instanceof ConnectException || cause instanceof UnknownHostException
					|| cause instanceof NoRouteToHostException) {
				return new Resolved(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_UNAVAILABLE",
						"Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.");
			}
		}
		return switch (status) {
			case NOT_FOUND -> new Resolved(status, "NOT_FOUND", "Không tìm thấy tài nguyên.");
			case METHOD_NOT_ALLOWED -> new Resolved(status, "METHOD_NOT_ALLOWED", "Phương thức không được hỗ trợ.");
			case UNSUPPORTED_MEDIA_TYPE -> new Resolved(status, "UNSUPPORTED_MEDIA_TYPE",
					"Định dạng dữ liệu không được hỗ trợ.");
			case UNAUTHORIZED -> new Resolved(status, "UNAUTHORIZED", "Vui lòng đăng nhập.");
			case FORBIDDEN -> new Resolved(status, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
			case TOO_MANY_REQUESTS -> new Resolved(status, "RATE_LIMITED", "Thao tác quá nhanh. Vui lòng thử lại sau.");
			case CONTENT_TOO_LARGE -> new Resolved(HttpStatus.CONTENT_TOO_LARGE, "PAYLOAD_TOO_LARGE",
					"Dữ liệu gửi lên quá lớn.");
			default -> status.is4xxClientError()
					? new Resolved(status, "BAD_REQUEST", "Yêu cầu không hợp lệ.")
					// Giu nguyen ma 5xx goc (vd 502/503 tu container), chi thay thong diep chung.
					: new Resolved(status.is5xxServerError() ? status : HttpStatus.INTERNAL_SERVER_ERROR,
							"INTERNAL_ERROR", "Đã có lỗi xảy ra. Vui lòng thử lại sau.");
		};
	}

	private static HttpStatus statusOf(HttpServletRequest request) {
		Object code = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
		HttpStatus status = code instanceof Integer value ? HttpStatus.resolve(value) : null;
		return status == null ? HttpStatus.INTERNAL_SERVER_ERROR : status;
	}
}
