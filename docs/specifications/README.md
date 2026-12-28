# Jak psát a kontrolovat specifikace ve Specline

Tým zná produkt. Specifikace mu má umožnit **rozhodnout, co se změní, najít pravidlo pro konkrétní situaci a ověřit výsledek**. Stejné zadání musí dávat smysl při prvním review i o tři měsíce později, když někdo řeší chybu.

| Potřebuji | Kde začít | Co si odnesu |
| --- | --- | --- |
| Použít skilly v Codexu | [Tvorba a review](skills.md) | Dva příklady zadání a použití v jiném projektu |
| Ujasnit funkci před psaním | [Záměr, průzkum kódu a rozhovor](discovery.md) | Ověřená fakta, rozhodnutí a otevřené větve |
| Ukázat návrh týmu | [Interaktivní náhled](preview.md) | Samostatné HTML s navigací, diagramy a snímky |
| Zadat menší změnu | [Šablony](templates.md) | Zadání s hranicemi a kritérii přijetí |
| Napsat specifikaci nebo přepsat starší verzi | [Jak psát](writing.md) | Osnovu podle témat, pravidla formulace a příklady úprav |
| Vybrat vhodný formát | [Vizuální čitelnost](visual.md) | Rozhodnutí mezi textem, tabulkou, diagramem a obrazovkou |
| Ověřit technické podklady | [Technická úplnost](technical.md) | Kontroly podle toho, co změna zasahuje |
| Posoudit návrh nebo jeho revizi | [Postup review](review.md) | Prioritizované nálezy, důkazy a rozsah, který je připravený |
| Vidět celý postup na příkladu | [Review Permissioning](permissioning-review.md) | Konkrétní rozpory, jejich dopad a testy pro další revizi |
| Zapsat výsledek do dnešního Specline | [Formát a ukázka](specline.md) | Jedna stránka s nabídkou témat |

## První průchod za jednu minutu

Přečti nadpisy a první větu každé kapitoly. Pak bez rozbalování detailů zkus odpovědět na následující otázky.

- **Změna.** Kdo dnes naráží na omezení? Co po změně zvládne? Co zůstane stejné?
- **Pravidlo.** Kde zjistím výsledek konkrétní akce pro konkrétní roli a stav? Co když akce neprojde?
- **Dopad.** Co se stane s existujícími daty, lidmi a rozpracovanými operacemi?
- **Jistota.** Co je dohodnuté, co je návrh a které rozhodnutí blokuje kterou část?
- **Ověření.** Jaký pozorovatelný výsledek prokáže splnění? Jak poznám, že se nestalo něco zakázaného?

Když odpověď chybí, nejdřív rozliš tři situace. Chybí-li rozhodnutí, zapiš otázku. Je-li rozhodnutí zahrabané, uprav strukturu. Připouští-li text dvě různé implementace s rozdílným výsledkem, zpřesni podmínku nebo výsledek.

## Kolik dokumentace je potřeba

| Rozsah změny | Začni s | Kdy přidat detail |
| --- | --- | --- |
| Jedna dobře ohraničená úprava | Krátké zadání, jeden příklad, kritéria přijetí | Jakmile vzniká další stav, závislost nebo dopad mimo danou obrazovku |
| Funkce přes několik částí produktu | Společný princip, témata, výjimky, dopad na zákazníky a otázky | Podle dotčených rozhraní, dat, oprávnění a provozu |
| Citlivá změna, například platby či migrace | Totéž a navíc dohledatelné kontroly rizik | Dolož zamítnutí, souběh, obnovu po chybě a způsob bezpečného nasazení tam, kde připadají v úvahu |

Náročnost určuje riziko omylu. Jediná věta o smazání dat může vyžadovat důkladnější review než několik obrazovek. Nevyžaduj kapitoly bez obsahu.

## Jak používat pravidla

Označení **P** patří psaní, **V** vizuální stránce a **T** technickým kontrolám. V připomínce uveď označení i konkrétní důkaz. Pravidla platí stejně pro člověka a pro asistované psaní. Interní postup a komentáře recenzenta zůstávají mimo publikovanou specifikaci.

Východiskem jsou [principy srozumitelného jazyka shrnuté IPLF](https://www.iplfederation.org/advancing-standards) a [IREB CPRE, oddíl 3.8](https://hub.ireb.org/media/pages/resources/cpre-foundation-level-syllabus/9c084b1cfd-1787039954/cpre_foundationlevel_syllabus_en_v.3.3.0.pdf#page=29). Jednotlivé stránky uvádějí podklady u konkrétních doporučení. Zdroje rozlišujeme podle toho, co dokládají.

- Standardy a technické příručky poskytují kritéria a slovník. U [ISO/IEC/IEEE 29148](https://www.iso.org/standard/72089.html) vycházíme z veřejného popisu rozsahu. Tato příručka sama nedokládá shodu s normou.
- Empirické studie pomáhají volit formu. Výsledek studie s výukovým textem je důvod vyzkoušet postup na specifikaci a změřit porozumění v týmu.
- Osnova, označení pravidel a závažnosti nálezů jsou pracovní konvence Specline. Při rozporu s doloženým rozhodnutím o produktu zachovej rozhodnutí a neshodu ukaž recenzentovi.

Při změně pravidla doplň případ, který má nově řešit, a ověř ho na dalších dokumentech. Při změně formátu aktualizuj [převod a ukázku](specline.md) podle skutečného parseru.
