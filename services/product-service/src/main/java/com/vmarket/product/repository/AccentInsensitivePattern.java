package com.vmarket.product.repository;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Regex tim kiem khong phan biet dau tieng Viet: "ca phe", "cà phê" va "CA PHE" deu khop
 * "Cà Phê". Chi nhung ky tu co trong bang bien the tieng Viet (nguyen am, chu d) moi duoc mo rong
 * thanh lop ky tu gom moi bien the co dau (thuong va hoa); ky tu khac (vd "ö", "û", "Å", chu Han,
 * chu Han Quoc) giu nguyen va duoc escape, nen go dung ten "Möller" van khop "Möller".
 * <p>
 * Ten san pham co the duoc luu o dang dau to hop (NFD, vd dan tu nguon khac): sau moi lop nguyen
 * am cho phep them dau to hop, va ky tu ngoai bang khop ca dang NFC lan NFD. He qua da biet: voi
 * ten luu dang NFD, tu khoa khong dau ("moller") cung khop "Möller" vi dau to hop bi bo qua sau
 * nguyen am; ten luu dang NFC thi khong.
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
	/** Dau to hop (NFD) co the theo sau chu cai trong ten da luu. */
	private static final String COMBINING_MARKS = "\\p{M}*";
	/**
	 * Do dai toi da cua tu khoa, bang gioi han ten san pham (ProductRequest.name). Moi nguyen am no ra
	 * khoang 40 ky tu regex, 200 ky tu van nam xa duoi gioi han do dai regex cua MongoDB.
	 */
	public static final int MAX_KEYWORD_LENGTH = 200;

	private AccentInsensitivePattern() {
	}

	/** Tu khoa sau khi bo ky tu dieu khien, trim va chuan hoa NFC. */
	public static String clean(String keyword) {
		return Normalizer.normalize(CONTROL.matcher(keyword).replaceAll(" ").trim(), Normalizer.Form.NFC);
	}

	/** Tu khoa dai hon {@value #MAX_KEYWORD_LENGTH} ky tu (sau khi lam sach) thi khong tim duoc. */
	public static boolean tooLong(String keyword) {
		String cleaned = clean(keyword);
		return cleaned.codePointCount(0, cleaned.length()) > MAX_KEYWORD_LENGTH;
	}

	/**
	 * Pattern (khong phan biet hoa thuong) khop tu khoa du nguoi dung go co dau hay khong. Tu khoa
	 * duoc bo ky tu dieu khien; tu khoa qua dai bi tu choi (khong cat ngam, de khong tra nham san pham
	 * chi giong phan dau ten).
	 *
	 * @throws IllegalArgumentException neu tu khoa dai hon {@value #MAX_KEYWORD_LENGTH} ky tu
	 */
	public static Pattern compile(String keyword) {
		if (tooLong(keyword)) {
			throw new IllegalArgumentException("Keyword longer than " + MAX_KEYWORD_LENGTH + " characters");
		}
		String cleaned = clean(keyword);
		StringBuilder regex = new StringBuilder();
		cleaned.codePoints().forEach(codePoint -> {
			String character = new String(Character.toChars(codePoint));
			String variants = VARIANTS.get(baseLetter(character));
			if (variants != null && variants.contains(character.toLowerCase(Locale.ROOT))) {
				// Ca hai kieu chu: co hoa sau dau cua MongoDB khong phai luc nao cung theo Unicode.
				regex.append('[').append(variants).append(variants.toUpperCase(Locale.ROOT)).append(']')
						.append(COMBINING_MARKS);
			} else {
				regex.append(literal(character));
			}
		});
		return Pattern.compile(regex.toString(), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
	}

	/** Ky tu ngoai bang: khop dung no, o dang NFC hoac NFD (vd "ö" hay "o" + dau hai cham). */
	private static String literal(String character) {
		String decomposed = Normalizer.normalize(character, Normalizer.Form.NFD);
		if (decomposed.equals(character)) return Pattern.quote(character);
		return "(?:" + Pattern.quote(character) + "|" + Pattern.quote(decomposed) + ")";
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
