# Jak psát produktové specifikace ve Specline

> Na tento pilot navazuje [znalostní báze pro tvorbu a review specifikací](../../docs/specifications/README.md). Pro nová zadání začni tam. Tato stránka zachycuje původní návrh.

Pracovní verze pro tým, který zná produkt. Pilotem je [Permissioning](reader.md). V [interaktivním náhledu](reader.html) zapneš tlačítkem **Poznámky k textu** komentáře k volbě struktury a odkazy na původní požadavky a rozhodnutí.

**Měřítkem je správné rozhodnutí čtenáře.** Po přečtení má vývojář, designér i člověk z produktu předpovědět stejný výsledek pro stejnou situaci. Při další návštěvě musí umět najít příslušné pravidlo přímo.

## Než začneš psát

1. Napiš jednou větou, co dnes uživatel nemůže udělat a co má nově zvládnout.
2. Sepiš otázky, se kterými lidé dokument otevřou při návrhu, implementaci a kontrole změny. Seskup je podle oblastí produktu.
3. Označ, co už tým zná, které pojmy mění význam a co dosud nikdo nerozhodl. V Permissioning se mění vztah mezi rolí a účtem. Fungování bankovního účtu vysvětlovat nemusíme.

Čtyři kritéria [ISO 24495-1](https://www.iplfederation.org/advancing-standards) pokrývají relevanci, dohledatelnost, srozumitelnost a použitelnost. Volba konkrétních kapitol je naše pracovní konvence. Při vymezení publika pomáhá [Google Technical Writing](https://developers.google.com/tech-writing/one/documents).

## Jak sestavit osnovu

| Část | Co má čtenář zjistit | V Permissioning |
| --- | --- | --- |
| Why we need this | Které dnešní omezení odstraňujeme, pro koho a v jakém rozsahu? | Všechny role dnes dávají plný přístup. První změna se týká bill pay. |
| How it works | Jaké pravidlo platí napříč produktem? Co má nový význam? | Akce a účet se musí potkat v jednom přiřazení. |
| Kapitoly podle produktu | Kdo co smí, kdy nastává změna a jaké jsou výjimky? | Role, přiřazení, viditelnost, platby a odebrání přístupu. |
| Existing customers | Co se stane s dnešními daty, přístupy a rozpracovanými akcemi? Kdy je nutné migraci zastavit? | Další Admin blokuje migraci. |
| Open questions | Co čeká na rozhodnutí, co tím stojí a co platí mezitím? | Q3 odkládá předání platby do Approvals. |
| Technical design | Kde se pravidla vynucují, jak se ukládají data a co může selhat? | Architecture, Data model, Security. |

Pro další funkci odvoď prostřední kapitoly z jejího slovníku. Když se nemění existující zákazníci ani data, stačí dopad uvést jednou v rozsahu změny. Společným základem je pořadí otázek. Počet kapitol se může lišit.

## Jak napsat jednu kapitolu

1. **Pojmenuj téma jazykem produktu.** Nadpis musí fungovat i v samotném obsahu. „Changing and revoking access“ pomůže dohledat odebrání přístupu. „Other scenarios“ čtenáři nenapoví, kam kliknout.
2. **Dej odpověď do první věty.** „Changes take effect on the next request, including requests from an existing session.“ Další odstavec může vysvětlit způsob vynucení. Viz [GOV.UK o struktuře textu](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/tone-of-voice/clear-structure/).
3. **Zapiš podmínku i pozorovatelný výsledek.** Místo „Handle pending invites correctly“ napiš „Reject deletion while a pending invitation holds the role.“ Zkus z věty sestavit jeden test. Viz [NASA o ověřitelných požadavcích](https://www.nasa.gov/reference/appendix-c-how-to-write-a-good-requirement/).
4. **Dodržuj rozdíly mezi pojmy.** Změna role zasahuje všechny držitele. Změna přiřazení zasahuje konkrétního člena nebo pozvánku. Pokud po záměně těchto slov věta pořád zní správně, zkontroluj její přesnost.
5. **Každé pravidlo popiš na jednom místě.** Výjimku přidej přímo k němu. Na ostatních místech odkaž na konkrétní kapitolu. Vztah k původním rozhodnutím a testům udržuj v metadatech.
6. **Příklad přidej tam, kde rozliší dvě možné interpretace.** Ve druhé kapitole stačí dva řádky se dvěma rolemi. Čtenář ostatních kapitol musí rozumět pravidlům i bez znalosti tohoto příkladu.
7. **Odděl rozhodnutí od návrhu.** U otevřené otázky zaznamenej dopad a dočasné chování. Rozpor mezi dvěma zdroji pojmenuj tam, kde ovlivní implementaci. V kapitole Security je takto označeno pořadí kontrol u neznámého klíče pro Admina.

## Kdy použít který formát

| Potřeba | Formát | Kontrola kvality |
| --- | --- | --- |
| Vyjádřit jedno pravidlo | Jedna až tři věty | Je jasné, koho se týká a od kdy platí? |
| Porovnat varianty | Tabulka se stejnou otázkou pro každý řádek | Jde z jednoho sloupce zjistit, kdo získá nový účet? |
| Vyjádřit závislost kroků | Číslovaný postup | Změní prohození kroků výsledek? Jinak použij odrážky. |
| Vysvětlit vazby | Diagram a krátké vysvětlení důsledku | Je vidět, proč se účty ukládají k přiřazení? |
| Upřesnit stav rozhraní | Obrazovka u pravidla, krátký popisek | Je jasné, který ovládací prvek má být skrytý a který nedostupný? |
| Dohledat úplný výčet | Volitelný detail nebo odkaz na referenci | Dá se správně rozhodnout o základním chování i po zavření detailu? |

Ponech viditelné podmínky, výjimky, zamítnutí a dopady migrace. Katalog klíčů nebo alternativní snímky obrazovky lze skrýt. Viz [GOV.UK Design System o rozbalovacích sekcích](https://design-system.service.gov.uk/components/accordion/) a [výzkum umístění textu u diagramů](https://eric.ed.gov/?id=EJ1186641).

## Jak ověřit pilot

Dej lidem z produktu, vývoje a QA stejnou verzi se skrytými redakčními poznámkami. Bez nápovědy je nech najít odpověď a vlastními slovy vysvětlit, podle čeho se rozhodli. Zaznamenej první zvolenou kapitolu, závěr a místo, kde váhali. Metoda vychází z [testování pomocí parafráze](https://digital.gov/guides/plain-language/test/paraphrase-testing).

| Otázka pro čtenáře | Očekávaná odpověď pro moderátora |
| --- | --- |
| Člen smí platit z A a pouze číst B. Může zaplatit z B? | Ne. Žádné přiřazení nepovoluje platbu z B. Oddíl 02. |
| Firma otevře nový účet. Kdo k němu získá přístup bez zásahu vlastníka? | Držitelé přiřazení na všechny účty v rozsahu příslušných oprávnění. Pevný výběr se nezmění. Oddíl 04. |
| Co vrátí přímý odkaz na účet bez práva jej zobrazit? | Stejnou chybu jako u neexistujícího účtu. Oddíl 05. |
| Uživatel má otevřený formulář. Vlastník mu mezitím odebral jedinou možnost platit. Projde odeslání? | Ne. Změna platí od dalšího požadavku. Oddíl 07. |
| Firma má dva Adminy. Koho převedeme na Bookkeeper? | Automaticky nikoho. Migrace se zastaví a čeká na Q4. Oddíly 08 a 09. |

Když lidé míří do jiné kapitoly, uprav nadpis nebo umístění. Když najdou správnou větu a vyvodí různé závěry, zpřesni podmínku a výsledek. Pokud chybí samotné rozhodnutí, předej otázku vlastníkovi produktu.

**Před převzetím do knowledge base** ověř stejná pravidla na druhé funkci s odlišným typem změny. Do společného základu převezmi jen zásady, které pomohou i tam. Výsledky čtenářského testu zatím nemáme.
