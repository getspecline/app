# Knowledge Graph – ověření vztahů

## Hypotéza před implementací

Stačí pro analýzu dopadu současná navigace? V lokálním demo workspace Frontyru bylo 259 aktuálních dokumentů a 391 odkazů relatedSlugs. Z nich mělo 62 také opačný odkaz. Ručně jsem v přímých důkazech vybral sedm závislostí mezi rolemi, přiřazeními a pozvánkami. Kontrola proběhla pouze pro čtení.

| Způsob dohledání sedmi předem zvolených párů | Nalezeno |
|---|---:|
| Odkaz od závislého dokumentu k podmínce | 4 |
| Odkazy oběma směry | 5 |
| Odkazy a přímé rodičovství oběma směry | 5 |

Chyběly například závislosti smazání role na přiřazení a přijetí pozvánky na dostupnosti role. Jde o záměrný výběr jednoho modulu. Z něj nelze odvodit přesnost agenta ani pokrytí celého produktu.

## Rozhodnutí

- Navigační odkaz sám neurčuje povinnost či pravidlo. Agent po kontrole konkrétního bloku zadá typ requires, governed_by nebo triggers, důvod, ID cílového dokumentu a ID dokládajícího bloku ve zdrojovém dokumentu.
- Vztahy patří do stejného snapshotu jako bloky. Projekci pro čtení lze sestavit z aktuálních revizí. Není potřeba samostatná grafová databáze ani migrace starých dokumentů.
- Vynechané pole relationships zachová i původní otisky. Změněný blok zneplatní původní podporu. Agent ji smí obnovit až po kontrole úplného seznamu. Prázdný seznam vztahy vymaže. Změna pořadí seznamu sama o sobě nevytváří revizi.
- Bez zdroje nebo u neznámého důkazu nová vazba nevznikne. Odvozené tvrzení s citací se při čtení zobrazí jako nejisté. Ověření bloku člověkem neověřuje samotnou vazbu.
- Cíle se kontrolují ve stejném workspace. Dvě různé vazby mohou být doloženy různými bloky. Stejná kombinace typu, cíle a bloku se nesmí opakovat. Změna rodiče nemění identitu dokumentu.

## Kontrola po implementaci

V izolovaném PostgreSQL jsem načetl poslední revize všech 259 dokumentů. Před zápisem vztahů průchod z rolí nevrátil žádnou odvozenou hranu. Přes writeKnowledge jsem zapsal sedm ručně určených vazeb do pěti dokumentů. traceImpact ze tří cílů vrátil přesně sedm očekávaných cest o délce jedna. Opakování pěti zápisů s opačným pořadím vztahů přidalo nula revizí. Změna textu dokládajícího bloku bez nového posouzení změnila výsledek na stale. Původní workspace zůstal pouze pro čtení. Kopie byla odstraněna.

Opakovatelná kontrola invariantů na anonymních datech je v `packages/core/src/knowledge-graph.test.ts`. Spuštění z kořene projektu je `pnpm --filter @specline/core exec vitest run src/knowledge.test.ts src/knowledge-graph.test.ts`.
