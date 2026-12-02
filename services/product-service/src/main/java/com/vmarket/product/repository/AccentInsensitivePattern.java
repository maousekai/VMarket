package com.vmarket.product.repository;

import java.text.Normalizer;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Regex tim kiem khong phan biet dau tieng Viet: "ca phe", "cà phê" va "CA PHE" deu khop
 * "Cà Phê". Moi nguyen am / chu d trong tu khoa duoc mo rong thanh lop ky tu gom moi bien the
 * co dau (thuong va hoa); ky tu khac duoc escape. Ten san pham luu dang NFC (dung san).
 */
public final class AccentInsensitivePattern {
	private static final Map<Character, String> VARIANTS = Map.of(
			'a', "aàáảãạăằắẳẵặâầấẩẫậ",
			'e', "eèéẻẽẹêềếểễệ",
			'i', "iìíỉĩị",
			'o', "oòóỏõọôồốổỗộơờớởỡợ",
			'u', "uùúủũụưừứửữự",
			'y', "yỳýỷỹỵ",
			'd', "dđ");
	private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{M}+");

	private AccentInsensitivePattern() {
	}

	/** Bo dau: NFD roi bo dau to hop, 'đ' thanh 'd', chu thuong. */
	static String fold(String text) {
		String decomposed = Normalizer.normalize(text, Normalizer.Form.NFD);
		return COMBINING_MARKS.matcher(decomposed).replaceAll("")
				.replace('đ', 'd').replace('Đ', 'D').toLowerCase(java.util.Locale.ROOT);
	}

	/** Pattern (khong phan biet hoa thuong) khop tu khoa du nguoi dung go co dau hay khong. */
	public static Pattern compile(String keyword) {
		StringBuilder regex = new StringBuilder();
		fold(keyword.trim()).codePoints().forEach(codePoint -> {
			String variants = codePoint < Character.MIN_SUPPLEMENTARY_CODE_POINT
					? VARIANTS.get((char) codePoint) : null;
			if (variants == null) {
				regex.append(Pattern.quote(new String(Character.toChars(codePoint))));
			} else {
				// Ca hai kieu chu: co hoa sau dau cua MongoDB khong phai luc nao cung theo Unicode.
				regex.append('[').append(variants).append(variants.toUpperCase(java.util.Locale.ROOT)).append(']');
			}
		});
		return Pattern.compile(regex.toString(), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
	}
}
