//! Devanagari -> Latin transliteration & accent folding for offline cross-script search.
//! Allows typing English letters (e.g., "paise", "deposit", "namaste") to find Hindi speech/text.

pub fn to_latin_searchable(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        let mapped = match c {
            // Vowels
            'अ' => Some("a"),
            'आ' | 'ा' => Some("a"),
            'इ' | 'ि' => Some("i"),
            'ई' | 'ी' => Some("ee"),
            'उ' | 'ु' => Some("u"),
            'ऊ' | 'ू' => Some("oo"),
            'ऋ' | 'ृ' => Some("ri"),
            'ए' | 'े' => Some("e"),
            'ऐ' | 'ै' => Some("ai"),
            'ओ' | 'ो' => Some("o"),
            'औ' | 'ौ' => Some("au"),
            // Nasal / halant / nukta
            'ं' | 'ँ' => Some("n"),
            'ः' => Some("h"),
            '्' => Some(""),
            '़' => Some(""),
            // Consonants
            'क' | 'क़' => Some("k"),
            'ख' | 'ख़' => Some("kh"),
            'ग' | 'ग़' => Some("g"),
            'घ' => Some("gh"),
            'ङ' => Some("ng"),
            'च' => Some("ch"),
            'छ' => Some("chh"),
            'ज' | 'ज़' => Some("j"),
            'झ' => Some("jh"),
            'ञ' => Some("ny"),
            'ट' | 'त' => Some("t"),
            'ठ' | 'थ' => Some("th"),
            'ड' | 'द' | 'ड़' => Some("d"),
            'ढ' | 'ध' | 'ढ़' => Some("dh"),
            'ण' | 'न' => Some("n"),
            'प' => Some("p"),
            'फ' | 'फ़' => Some("ph"),
            'ब' => Some("b"),
            'भ' => Some("bh"),
            'म' => Some("m"),
            'य' => Some("y"),
            'र' => Some("r"),
            'ल' => Some("l"),
            'व' => Some("v"),
            'श' | 'ष' => Some("sh"),
            'स' => Some("s"),
            'ह' => Some("h"),
            // Digits
            '०' => Some("0"),
            '१' => Some("1"),
            '२' => Some("2"),
            '३' => Some("3"),
            '४' => Some("4"),
            '५' => Some("5"),
            '६' => Some("6"),
            '७' => Some("7"),
            '८' => Some("8"),
            '९' => Some("9"),
            '।' => Some(" "),
            _ => None,
        };

        if let Some(m) = mapped {
            out.push_str(m);
            // Add inherent 'a' after a consonant unless followed by a matra/halant/whitespace
            let is_consonant = ('क'..='ह').contains(&c) && !matches!(c, '्');
            if is_consonant {
                if let Some(&next) = chars.get(i + 1) {
                    let is_matra_or_virama = matches!(
                        next,
                        'ा' | 'ि' | 'ी' | 'ु' | 'ू' | 'ृ' | 'े' | 'ै' | 'ो' | 'ौ' | '्' | 'ं' | 'ँ' | 'ः'
                    );
                    if !is_matra_or_virama && !next.is_whitespace() && next.is_alphabetic() {
                        out.push('a');
                    }
                }
            }
        } else {
            out.extend(c.to_lowercase());
        }
        i += 1;
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transliterates_hindi_words_to_latin() {
        assert_eq!(to_latin_searchable("नमस्ते"), "namaste");
        assert_eq!(to_latin_searchable("पैसे"), "paise");
        assert_eq!(to_latin_searchable("किराया"), "kiraya");
        assert_eq!(to_latin_searchable("₹90,000 deposit"), "₹90,000 deposit");
    }
}
