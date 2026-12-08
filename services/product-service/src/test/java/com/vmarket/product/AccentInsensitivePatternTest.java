package com.vmarket.product;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.text.Normalizer;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;

import com.vmarket.product.repository.AccentInsensitivePattern;

class AccentInsensitivePatternTest {
	private static boolean matches(String keyword, String name) {
		return AccentInsensitivePattern.compile(keyword).matcher(name).find();
	}

	@Test
	void keywordWithoutAccentsMatchesAccentedName() {
		assertThat(matches("ca phe", "Phin Nhôm Pha Cà Phê")).isTrue();
		assertThat(matches("ao so mi", "Áo Sơ Mi Nam Công Sở")).isTrue();
		assertThat(matches("mi quang", "Mì Quảng Gà Đóng Gói")).isTrue();
		assertThat(matches("da nang", "Tré Đà Nẵng Gói 10 Cái")).isTrue();
	}

	@Test
	void accentedAndUpperCaseKeywordsStillMatch() {
		assertThat(matches("cà phê", "Cà Phê Robusta")).isTrue();
		assertThat(matches("CÀ PHÊ", "cà phê robusta")).isTrue();
		assertThat(matches("Đà", "tré đà nẵng")).isTrue();
	}

	@Test
	void decomposedInputFromSomeKeyboardsIsHandled() {
		String decomposed = java.text.Normalizer.normalize("cà phê", java.text.Normalizer.Form.NFD);
		assertThat(matches(decomposed, "Cà Phê")).isTrue();
	}

	@Test
	void doesNotMatchADifferentWord() {
		assertThat(matches("ca phe", "Cá Kho Làng Vũ Đại")).isFalse();
		assertThat(matches("giay", "Áo Sơ Mi")).isFalse();
	}

	@Test
	void nonVietnameseScriptsStillMatchLikeBefore() {
		assertThat(matches("한국", "라면 한국 매운맛")).isTrue();
		assertThat(matches("ガ", "ガラス")).isTrue();
		assertThat(matches("☕", "Cà phê ☕ sáng")).isTrue();
	}

	@Test
	void accentedLatinOutsideTheVietnameseTableMatchesItselfExactly() {
		assertThat(matches("Möller", "Möller Kitchen")).isTrue();
		assertThat(matches("Ångström", "Thước Ångström")).isTrue();
		assertThat(matches("crème brûlée", "Bánh crème brûlée")).isTrue();
		// Khong mo rong ra ngoai bang: "ö" khong khop "o" thuong.
		assertThat(matches("Möller", "Moller")).isFalse();
		// Chu hoa ngoai bang van khop khong phan biet hoa thuong, ca ten luu dang NFD.
		assertThat(matches("MÖLLER", "möller")).isTrue();
		assertThat(matches("Åsa", Normalizer.normalize("åsa", Normalizer.Form.NFD))).isTrue();
	}

	@Test
	void namesStoredAsDecomposedUnicodeStillMatch() {
		String nfd = Normalizer.normalize("Cà Phê Sữa Đá", Normalizer.Form.NFD);
		assertThat(matches("ca phe", nfd)).isTrue();
		assertThat(matches("cà phê", nfd)).isTrue();
		assertThat(matches("sua da", nfd)).isTrue();
		assertThat(matches("crème", Normalizer.normalize("Bánh crème", Normalizer.Form.NFD))).isTrue();
		assertThat(matches("Möller", Normalizer.normalize("Möller", Normalizer.Form.NFD))).isTrue();
	}

	@Test
	void fullLengthNamesAreNotTruncated() {
		String prefix = "x".repeat(100);
		String standard = prefix + " bản tiêu chuẩn";
		String upgraded = prefix + " bản nâng cấp";
		assertThat(matches(standard, standard)).isTrue();
		assertThat(matches(standard, upgraded)).isFalse();
		// Ten dai toi da (200 ky tu, toan nguyen am) van bien dich duoc va du ngan cho MongoDB.
		String longest = "ơ".repeat(AccentInsensitivePattern.MAX_KEYWORD_LENGTH);
		// Gioi han regex cua MongoDB tinh theo byte (32.764).
		assertThat(AccentInsensitivePattern.compile(longest).pattern()
				.getBytes(java.nio.charset.StandardCharsets.UTF_8).length).isLessThan(25_000);
	}

	@Test
	void keywordsLongerThanTheNameLimitAreRejectedNotTruncated() {
		String tooLong = "a".repeat(AccentInsensitivePattern.MAX_KEYWORD_LENGTH + 1);
		assertThat(AccentInsensitivePattern.tooLong(tooLong)).isTrue();
		assertThat(AccentInsensitivePattern.tooLong("  " + "a".repeat(200) + "  ")).isFalse();
		assertThatThrownBy(() -> AccentInsensitivePattern.compile(tooLong))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void keywordOfOnlyControlCharactersCleansToBlank() {
		assertThat(AccentInsensitivePattern.clean("\u0000\u0001 \t")).isBlank();
	}

	@Test
	void controlCharactersDropped() {
		// Ky tu dieu khien thanh dau cach, khong lot vao regex gui MongoDB.
		assertThat(AccentInsensitivePattern.compile("ca\u0000phe").pattern()).doesNotContain("\u0000");
		assertThat(matches("ca\u0000phe", "cà phê")).isTrue();
	}

	@Test
	void regexMetacharactersAreLiteral() {
		assertThat(matches("a.b", "axb")).isFalse();
		assertThat(matches("(1+1)", "Combo (1+1) ưu đãi")).isTrue();
		Pattern pattern = AccentInsensitivePattern.compile("%");
		assertThat(pattern.matcher("giảm 50%").find()).isTrue();
	}
}
