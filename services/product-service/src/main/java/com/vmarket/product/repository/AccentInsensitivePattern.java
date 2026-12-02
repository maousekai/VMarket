package com.vmarket.product.repository;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Regex tim kiem khong phan biet dau tieng Viet: "ca phe", "cà phê" va "CA PHE" deu khop
 * "Cà Phê". Moi nguyen am / chu d (co dau hay khong) trong tu khoa duoc mo rong thanh lop ky tu
 * gom moi bien the co dau (thuong va hoa); ky tu khac giu nguyen dang NFC va duoc escape, nen chu
 * khong phai tieng Viet (vd Han, Han Quoc) van khop nhu truoc. Ten san pham luu dang NFC.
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
	private static final Pattern CONTROL = Pattern.compile("\\p{Cntrl}");
	/** Moi nguyen am no ra 12-34 ky tu regex: cat tu khoa de regex khong vuot gioi han cua MongoDB. */
	public static final int MAX_KEYWORD_LENGTH = 100;

	private AccentInsensitivePattern() {
	}

	/**
	 * Pattern (khong phan biet hoa thuong) khop tu khoa du nguoi dung go co dau hay khong.
	 * Tu khoa duoc bo ky tu dieu khien, cat con {@value #MAX_KEYWORD_LENGTH} ky tu.
	 */
	public static Pattern compile(String keyword) {
		String cleaned = Normalizer.normalize(CONTROL.matcher(keyword).replaceAll(" ").trim(), Normalizer.Form.NFC);
		if (cleaned.codePointCount(0, cleaned.length()) > MAX_KEYWORD_LENGTH) {
			cleaned = cleaned.substring(0, cleaned.offsetByCodePoints(0, MAX_KEYWORD_LENGTH));
		}
		StringBuilder regex = new StringBuilder();
		cleaned.codePoints().forEach(codePoint -> {
			String character = new String(Character.toChars(codePoint));
			String variants = VARIANTS.get(baseLetter(character));
			if (variants == null) {
				regex.append(Pattern.quote(character));
			} else {
				// Ca hai kieu chu: co hoa sau dau cua MongoDB khong phai luc nao cung theo Unicode.
				regex.append('[').append(variants).append(variants.toUpperCase(Locale.ROOT)).append(']');
			}
		});
		return Pattern.compile(regex.toString(), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
	}

	/** Chu cai Latin goc cua mot ky tu ('ệ' -> 'e', 'Đ' -> 'd'); ky tu khac tra ve 0. */
	private static char baseLetter(String character) {
		if ("đ".equals(character) || "Đ".equals(character)) return 'd';
		String decomposed = Normalizer.normalize(character, Normalizer.Form.NFD);
		char base = Character.toLowerCase(decomposed.charAt(0));
		boolean onlyMarks = decomposed.codePoints().skip(1)
				.allMatch(cp -> Character.getType(cp) == Character.NON_SPACING_MARK);
		return base < 128 && onlyMarks ? base : 0;
	}
}
