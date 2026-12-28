# Šablony pro zadání, specifikaci a review

[Znalostní báze](README.md) · [Kompatibilní ukázka pro Specline](specline.md)

Zkopíruj potřebnou část. Hranaté závorky nahraď konkrétním obsahem. V publikované verzi vynech nepoužité položky. Chybějící rozhodnutí, na němž závisí výsledek, zachovej jako otázku.

## Krátké zadání

```markdown
# [Pozorovatelná změna]

[Komu] dnes [omezení] brání v [činnost]. Po změně [výsledek].
Rozsah zahrnuje [části produktu]. Beze změny zůstává [hranice].

## Očekávané chování

| Výchozí stav | Akce | Výsledek |
| --- | --- | --- |
| [Běžný stav] | [Akce] | [Pozorovatelný úspěch] |
| [Hraniční stav] | [Akce] | [Reakce a co zůstává beze změny] |

## Převzetí

- [Kritérium a způsob ověření]
- [Dopad na stávající uživatele a jejich data]
- [Podklad a případná otevřená závislost]
```

Zadání lze formulovat i bez uživatelského příběhu. Důležité jsou potřeba, výsledek a převzetí. Viz [GOV.UK o zadání a kritériích přijetí](https://www.gov.uk/service-manual/agile-delivery/writing-user-stories).

## Specifikace pro čtenáře

Jedna stránka s jedním menu. Použij [krátkou ukázku](example.md) a [pokyny pro zápis](specline.md). Každé téma začíná výsledkem. Výjimku a ověřitelný dopad popiš přímo u pravidla. Ukaž také technický průběh, změny dat a migraci. Pro vazby tabulek použij `erDiagram`, pro komunikaci služeb `sequenceDiagram`. Na konec patří pouze nevyřešené otázky. Další šablony slouží k přípravě a kontrole mimo čtenářský dokument.

## Záznam pravidla a důkazu

| ID | Zdroj | Podmínka a akce | Očekávaný výsledek | Ověření |
| --- | --- | --- | --- | --- |
| [R…] | [D… nebo zdroj a verze] | [Kdo, v jakém stavu, co udělá] | [Výsledek a hranice] | [Případ, metoda a důkaz] |

Jeden případ může ověřit několik pravidel a jedno pravidlo může potřebovat několik případů. Očekávání napiš dřív, než znáš výsledek testu. U automatizovaných scénářů lze využít [Given, When, Then](https://cucumber.io/docs/gherkin/reference/).

## Otázka a následné rozhodnutí

```markdown
### [Q…] [Jaký konkrétní výsledek není určen?]

- Příklad, na kterém se možnosti liší — [vstupy a rozdíl ve výsledku]
- Blokuje — [konkrétní rozsah]
- Do rozhodnutí — [doložený postup nebo dosud neurčeno]
- Rozhoduje — [odpovědná role nebo dosud neurčeno]
- Potřeba rozhodnout před — [událost nebo datum]

Po rozhodnutí [D…] — [výsledek, důvod, zvažované alternativy,
kdo potvrdil a ve které revizi, dotčená pravidla a testy].
```

## Výstup review

```markdown
# Review [dokument a revize]

Rozsah a účel — [co jsme posuzovali a pro jaké rozhodnutí]
Podklady — [zdroje, verze a co chybělo]
Závěr — [připravená část, blokovaná část a důvody]

## [Závažnost] [Konkrétní důsledek]

- Místo a pravidlo — [kapitola, krátký důkaz, ID pravidla z příručky]
- Situace — [nejmenší vstup, na němž je problém vidět]
- Dopad — [které výsledky se liší a koho to zasáhne]
- Náprava — [nejmenší oprava nebo přesná otázka]
- Uzavření — [odpovědnost a případ, který má po opravě projít]

## Zbývající nejistota

[Co nebylo ověřeno, které důkazy chybí a co znovu prověřit]
```

## Zadání pro asistované zpracování

Tyto pokyny slouží při práci s příručkou. Do výsledné specifikace je nevkládej.

**Tvorba.** Použij dodané podklady, jazyk dokumentu a pravidla P1–P6. Nejprve ověř účel, zamýšlené publikum a cílový formát. Zvol relevantní oblasti T1–T8 a formáty V1–V6. Vrať specifikaci a odděleně přehled zdrojů, nepotvrzených závěrů a nepokrytých požadavků. Nevyplňuj mezery domněnkami.

**Review.** Projdi [postup review](review.md) nad uvedenou revizí. Vrať nejsilnější doložené nálezy v pořadí podle dopadu. U každého uveď konkrétní situaci a podmínku uzavření. Odděl věcný rozpor, existující otevřenou otázku, doporučení ke čtení a chybějící důkaz. Nepřepisuj rozhodnutí vlastníka. Přiznej, které vizuální a uživatelské kontroly neproběhly.
