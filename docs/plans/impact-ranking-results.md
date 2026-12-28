# Výběr vlastníka a pořadí dopadů

## Co nasadit

Při změně pravidla si agent vyžádá deset výsledků `search_context`. Porovná obsah a výjimky, potvrdí vlastníka přes `read_context` a zavolá `trace_impact` s jeho ID v `entryIds` a původním pořadím vyhledávání v `searchEntryIds`. Bez potvrzeného vlastníka upřesní otázku. Běžné hledání zůstává na pěti výsledcích.

Nové volitelné pole `shortlist` obsahuje maximálně pět různých dokumentů, případně méně při nižším limitu. Přednost mají doložené přímé vazby. Zbytek doplní původní hledání. Pole `root` odliší vlastníka, `supported` označuje podporu v grafu a `searchRank` původní pořadí. `displaced` zachová ID vytlačených výsledků pro následnou kontrolu. Kompletní cesty zůstávají v `results`. Bez nového vstupu se rozhraní nezmění.

## Jak jsme vybírali

Použili jsme 259 zmrazených dokumentů Frontyru a 114 prověřených vazeb z většího slepého testu po [původním pilotu](impact-results.md). Pro volbu pořadí jsme použili účty, fakturaci a onboarding (24 otázek). Úhrady faktur a platby (16) jsme při výběru variant odložili. Souhrnné výsledky těchto modulů jsme znali z předchozího měření.

Při výběru vlastníka z deseti kandidátů dosáhlo pořadí graf první na vývojové sadě 19/24. Rezervace prvního místa E5 měla rovněž 19/24, rezervace dvou míst 18/24. Vyřazení vybraného vlastníka dalo 16/24, protože agent někdy jako vlastníka označí samotný očekávaný dopad. Před kontrolou odložených dat jsme zvolili jedno chráněné místo. Na odložené sadě dosáhlo 8/16 proti 9/16 pro původní pořadí. Na 12 doplňkových otázkách měly obě varianty 9/12. Chráněné místo jsme proto nezavedli.

| Sada | E5 samotné | Graf + E5, vlastník z 5 | Graf + E5, vlastník z 10 |
|---|---:|---:|---:|
| Původních 40 | 17 | 27 | 28 |
| Dalších 12 | 5 | 8 | 9 |
| Z toho 8 nových dvojic | 2 | 4 | 5 |

Zásah znamená, že mezi pěti výsledky je předem označený návazný dokument. Správný vlastník byl u původních otázek mezi pěti kandidáty 29krát a mezi deseti 34krát. Agent jej vybral 28krát a 32krát. U doplňkových otázek ho vybral 9krát a 11krát. Výběr z deseti je nákladnější na kontext a přínos pro koncový výsledek je malý. Původní výběr z pěti využívá archivované odpovědi jiných sessions s delšími ukázkami. U nových otázek měly obě skupiny stejnou délku ukázek. Výběr byl vynucený i při nejistotě.

Všech 52 pořadí jsme po implementaci porovnali s výstupem skutečného `traceImpact` na dočasné PostgreSQL. Při prvním přehrání jsme odhalili záměnu grafu u doplňkové sady. Po opravě na stejných 114 vazeb zůstaly kandidátní seznamy E5 beze změny a všechna pořadí se přesně shodovala. Dva očekávané dokumenty z původní sady se přesunuly do `displaced`, které do skóre nepočítáme.

Doplňkové otázky vznikly nad stejným produktem. Autor měl v historii ukázky dřívějších otázek. Čtyři dvojice se opakovaly, proto uvádíme i výsledek bez nich. Žádné měření zde neprokazuje obecnou přesnost na jiném produktu.

## Další ověření

- [Automatická kontrola důkazů](graph-health-results.md)
- [Vazby mezi moduly](discovery-cross-module-results.md)
- Anonymní regresní testy pokrývají pořadí, izolaci workspace, duplicity, nepodložené vazby a nižší limit v `packages/core/src/impact.test.ts`.
