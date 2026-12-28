# Od nápadu k rozhodnutím

[Znalostní báze](README.md) · [Šablony](templates.md) · [Přehled použití skillů](skills.md)

Cílem rozhovoru je zjistit, co má produkt udělat v situacích s různým možným výsledkem. Postup vychází z [grill-me](https://github.com/mattpocock/skills/blob/main/skills/productivity/grill-me/SKILL.md) a [grilling od Matta Pococka](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md). Ve Specline navíc odpovědi propojujeme s požadavky, kontrolními případy a kapitolami dokumentu.

## 1. Ujasni záměr

Zadání převeď na krátké shrnutí. Kdo má jaký problém, co má po změně zvládnout, kde začíná a končí první verze a jak poznáme úspěch? Odliš přesně zadané hranice od svého výkladu. Pokud by dvě interpretace vedly k různým funkcím, vyjasni nejdřív tuto volbu. Pouhé zopakování jasného zadání formou otázky čtenáři nepomůže.

## 2. Zjisti dnešní stav v cílovém produktu

Začni pojmy produktu, starší specifikací, rozhodnutími a změnami od její verze. Sleduj reálný vstup přes UI, API nebo událost k místu vynucení pravidla, zápisu dat a vedlejším účinkům. Najdi i odmítnutou cestu. Prověř stávající testy a analogickou funkci. Při změně dat přečti schéma a relevantní migraci. Nepřístupný zdroj označ. Kód editoru Specline nemusí být kódem popisovaného produktu.

Pracovní poznámky drž mimo specifikaci. U každého důležitého zjištění eviduj místo (soubor a symbol, test, revizi dokumentu), co dokládá, kterou volbu omezuje a co zůstává neznámé. Rozpor implementace a zadání může být samotným účelem změny.

## 3. Ptej se podle závislostí

1. Sepiš rozhodnutí, na kterých závisí další části návrhu. Pro každé zvaž běžný stav, odmítnutí, hranici, změnu za běhu a zkušenost existujícího zákazníka. Vynech nerelevantní větve.
2. Vyřaď fakta dohledatelná v repozitáři a již dohodnuté odpovědi. U zbývajících voleb popiš nejmenší konkrétní situaci, ve které se varianty liší.
3. Vyber rozhodnutí s největším dopadem, jehož předpoklady jsou známé. Polož jednu stručnou otázku. Nezávislé otázky můžeš spojit do krátkého kola. Pojmenuj důsledek, uveď doporučení s důvodem i nevýhodou a umožni jinou odpověď.
4. Počkej na odpověď. Aktualizuj stav rozhodnutí, znovu prověř dotčené části kódu a odstraň větve, které přestaly dávat smysl. Změní-li se předchozí volba, vrať do hry jen rozhodnutí, která na ní závisejí.
5. Rozliš potvrzeno, zamítnuto, výslovně odloženo, delegováno a dosud nevyřešeno. Pokud uživatel nechá volbu na tobě, uveď, co jsi zvolil a proč. Nedoplňuj své doporučení jako jeho souhlas.

**Ukázka otázky.** „Pozvánka obsahuje jednu roli pro účty A a B. Před přijetím účet B zanikne. Má pozvaný získat přístup pouze k A, nebo má celá pozvánka selhat? Doporučuji zachovat A, protože se nepřidá žádné nové oprávnění. Uživatel ale získá jiný rozsah, než vlastník původně odeslal.“

Pokud má zůstat A, další otázka může řešit, kdo se o úpravě dozví. Pokud má přijetí selhat, řeš nápravu pozvánky. Pokud již platný kontrakt určuje nápravu, použij ho. Ukázka nepředjímá rozhodnutí pro Permissioning.

## 4. Uzavři rozhovor a přejdi k psaní

Jakmile každá významná větev má doložené pravidlo nebo výslovně popsanou mez, shrň rozsah, potvrzené volby, výjimky a odloženou práci. Pokud zásadní volba stále určuje samotnou podobu funkce, polož ji před zahájením psaní. Když uživatel výslovně chce rozpracovaný návrh bez dalších dotazů, ponech nejistoty viditelné a závěr o připravenosti omez podle nich.

| Stav | Kam patří |
| --- | --- |
| Zjištění z kódu | Současné chování nebo technické omezení s odkazem na důkaz |
| Potvrzená volba | Rozhodnutí D, pravidlo v tematické kapitole a ověřovací případ |
| Nevyřešená volba | Otázka Q s blokovanou oblastí, prozatímním postupem a odpovědností, pokud je známá |
| Změněné rozhodnutí | Původní ID a odkaz na nástupce, revize závislých požadavků a kontrol |
| Zamítnutá alternativa | Jen pokud vysvětluje důležitý kompromis a existuje podklad pro zamítnutí |

Teprve potom vytvoř dokument podle [pravidel psaní](writing.md). Při revizi existující specifikace zachovej její ID a přejdi rovnou k dopadům změny na známé rozhodovací větve.
