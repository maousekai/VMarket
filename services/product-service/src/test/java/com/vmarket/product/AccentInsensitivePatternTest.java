package com.vmarket.product;

import static org.assertj.core.api.Assertions.assertThat;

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
	void longKeywordsAreCappedAndControlCharactersDropped() {
		String longKeyword = "a".repeat(5000);
		assertThat(AccentInsensitivePattern.compile(longKeyword).pattern().length()).isLessThan(8000);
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
