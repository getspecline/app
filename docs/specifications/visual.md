# Vizuální čitelnost specifikace

[Znalostní báze](README.md) · [Psaní](writing.md) · [Review](review.md)

## V1 · Vyber formát podle otázky

| Potřeba | Formát | Kontrola |
| --- | --- | --- |
| Vyjádřit jedno pravidlo | Krátký odstavec | Je výsledek v první větě? |
| Vyjmenovat nezávislé podmínky | Odrážky se stejnou větnou stavbou | Lze každou přečíst samostatně? |
| Dodržet závazné pořadí | Číslované kroky | Změní prohození kroků výsledek? |
| Porovnat varianty nebo oprávnění | Tabulka či rozhodovací matice | Odpovídá každý sloupec na stejnou otázku u všech řádků? |
| Rozlišit povolené přechody | Stavový diagram | Je vidět spouštěč, cílový stav a zakázaná cesta? |
| Vysvětlit komunikaci systémů | Sekvenční diagram | Je patrné, kde se tok zastaví při chybě? |
| Ukázat odpovědnosti a závislosti | Diagram architektury | Je zřejmé, kdo komponentu vlastní a co se mění? |
| Ukázat změnu dat | Vztahový diagram a stručný seznam změn | Lze určit násobnost, povinnost vazby a dopad na stará data? |
| Odlišit stavy obrazovky | Snímek u pravidla s popisem rozdílu | Pozná čtenář stav i bez snímku nebo bez přepnutí varianty? |

Čím jednodušší otázka, tím méně prvků je třeba. Tabulku s jednou krátkou odpovědí nahraď větou. Karty používej pro samostatně čtené položky. Potřebuje-li člověk porovnat vlastnosti ve stejném pořadí, usnadní mu práci zarovnané sloupce. Podklady poskytují [Google o seznamech a tabulkách](https://developers.google.com/tech-writing/one/lists-and-tables) a [Google o ilustracích](https://developers.google.com/tech-writing/two/illustrations).

## V2 · Vytvoř čitelnou hierarchii

- Každá úroveň nadpisu vyjadřuje skutečné členění. Nadpis připoj menší mezerou k následujícímu obsahu, větší mezerou odděl předchozí téma. Tučný odstavec nenahradí nadpis v navigaci.
- Každý odstavec řeší jednu otázku. Zvýrazni rozhodující důsledek, například zastavení migrace. Když je tučná většina stránky, zvýraznění ztrácí informační hodnotu.
- Obsah delšího dokumentu kopíruje nadpisy a ukazuje aktuální místo. Odkaz pojmenuj podle cíle. „Pravidlo pro nové účty“ umožní odhadnout cíl lépe než „zde“.
- Pro souvislou latinku začni přibližně na 66 znacích na řádek a řádkování kolem 1,5. Ověř skutečné písmo a šířku panelu. Tabulky nebo krátké popisky mají jiné potřeby. Jde o výchozí hodnoty [USWDS](https://designsystem.digital.gov/components/typography/), nikoli o odvozenou podmínku shody s WCAG.

Kontroluj hierarchii i bez stylů pomocí [sémantiky nadpisů W3C](https://www.w3.org/WAI/tutorials/page-structure/headings/).

## V3 · Sniž náklady na porovnání

**Příklad z Permissioning.** Co se změní po otevření dalšího účtu?

| Rozsah přiřazení | Zahrne nový účet? | Zásah vlastníka |
| --- | --- | --- |
| Všechny současné a budoucí účty | Ano | Žádný |
| Konkrétní účty | Ne | Přidat účet do výběru, má-li být dostupný |

Uveď porovnávaný objekt vlevo, jednotky v záhlaví a podmínku nad tabulkou. Prázdná buňka nesmí zastupovat několik významů. Odliš „neplatí“, „neznámé“ a „nepovoleno“. Nepoužívej samotné barevné tečky. Když se podmínky nevejdou bez odstavců v buňkách, rozděl matici podle otázky.

Hlavičky musí být rozpoznatelné i asistivní technologií. U vícenásobného záhlaví pomáhá často rozdělení tabulky. [Návod W3C pro tabulky](https://www.w3.org/WAI/tutorials/tables/).

## V4 · Diagram nebo obrazovka musí něco vysvětlit

Pro změnu databázového schématu ve Specline použij ER diagram s viditelným rozdílem před a po změně. Odliš nový či změněný klíč, kardinality a zachované tabulky. Pro složitější rozhodovací logiku použij vývojový diagram včetně zamítnutí. Vyznač, které pořadí kontrol ještě čeká na potvrzení. Přepínání scénářů je doplněk k úplnému přehledu.

U dlouhých obrazovek v hlavním textu ukaž čitelný výřez. Ponech dostupný celý snímek, pojmenované stavy vedle sebe, stručný důsledek u každé varianty a ovládání klávesnicí. Vizuálně zkontroluj, že výřez neodřezává podmínku, úroveň oprávnění nebo výsledek. [Příklad přípravy snímků](preview.md).

**Příklad vztahu.** Rozsah účtů patří přiřazení. Dva lidé se stejnou rolí proto mohou mít přístup k různým účtům.

```mermaid
flowchart LR
  M["Člen"] -->|"má 1 až N"| A["Přiřazení"]
  A -->|"používá 1"| R["Role"]
  R -->|"uděluje"| P["Oprávnění"]
  A -->|"vymezuje"| S["Rozsah účtů"]
```

Diagram zachycuje aktivního člena a vlastní role. Pozvánky a zvláštní postavení Admina jsou mimo tento výřez. Textová alternativa popisuje i vztahy. Člen má jedno či více přiřazení, každé odkazuje na jednu roli a má vlastní rozsah. Oprávnění určuje role.

1. Pojmenuj výřez a drž jednu úroveň podrobnosti. Databázové sloupce nepatří do přehledu odpovědností služeb.
2. Šipkám dej význam, dodrž směr čtení a vysvětli symboly. Změnu, stávající stav a externí část rozliš i textem. U dat ukaž klíče a kardinality, pokud rozhodují o chování.
3. Připoj závěr přímo k obrázku. U stavů rozhraní popiš roli uživatele, předpoklady, konkrétní prvek a reakci. Odliš skutečný stav od návrhu. Použij ukázková data.
4. Významový obrázek opatři krátkým alternativním popisem. U složitého diagramu doplň vedle něj text či tabulku se stejnou podstatnou informací. Detailní popis neduplikuj, pokud ho už obsahuje okolní text.
5. Ověř čitelnost ve skutečné šířce. Pokud je třeba neustále zvětšovat, ukaž dva samostatně pochopitelné výřezy s vazbou na přehled.

Vycházíme z [kontrolních otázek C4](https://c4model.com/diagrams/checklist) a [doporučení W3C pro složité obrázky](https://www.w3.org/WAI/tutorials/images/complex/). [Metaanalýza Schroedera a Cenkci](https://eric.ed.gov/?id=EJ1186641) podporuje umístění výkladu u související grafiky ve výukových materiálech. V technické specifikaci tento přenos ověř čtenářským testem.

## V5 · Rozhodnutí musí jít najít i bez klikání

Nech viditelné podmínky, zákaz, výjimku měnící výsledek, kritérium přijetí, blokující otázku a dopad na stávající data. Rozbalit lze například celý katalog klíčů, původní zdůvodnění nebo další velikosti obrazovek.

Pojmenuj obsah ovladače konkrétně, například „20 klíčů oprávnění a výchozí role“. Ukaž stav otevření a ověř ovládání klávesnicí. Nezanořuj rozbalovací sekce. Rozdíly mezi variantami, které musí čtenář porovnat, uveď společně v přehledu. Viz [GOV.UK Design System](https://design-system.service.gov.uk/components/accordion/).

## V6 · Kontroluj vykreslený dokument

Tyto kontroly se týkají i čtečky. Nález odděl od vady textu. Jde o výběr kritérií [WCAG 2.2](https://www.w3.org/TR/WCAG22/), ne o úplný audit přístupnosti.

- [Kontrast textu](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) na úrovni AA má být alespoň 4,5 ∶ 1 u běžného a 3 ∶ 1 u velkého textu podle definice WCAG, s uvedenými výjimkami. [Důležité grafické části a stavy ovladačů](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) kontroluj vůči sousedním barvám při 3 ∶ 1. [Barva sama](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) nesmí nést celý význam.
- Při šířce 320 CSS px zkontroluj [přizpůsobení obsahu](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). Dvourozměrná tabulka nebo mapa může mít vlastní posun, pokud je nutný pro význam. Okolní text musí zůstat čitelný bez posouvání do stran.
- Změň [mezery v textu](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) na řádkování 1,5násobku, odstup za odstavcem 2násobku, mezery mezi písmeny 0,12násobku a slovy 0,16násobku velikosti písma. Jde o test uživatelského přizpůsobení. Nic se nesmí ztratit ani překrýt.
- Projdi [klávesnicí](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) navigaci, odkazy, detaily i přepínání obrazovek. [Fokus musí být viditelný](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) a [nesmí ho zcela zakrýt pevný panel](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html). Po zavření dialogu zkontroluj návrat na ovladač.
- Pokud tým používá tisk nebo export, zkus export bez interakcí. Hledej uříznuté diagramy, osiřelé nadpisy a chybějící důsledky rozhodnutí.
