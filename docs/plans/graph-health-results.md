# Kontrola důkazů v grafu

## Rozhodnutí

Slabou shodu mezi zdůvodněním vazby a podpůrným blokem zobrazovat jako podnět k přečtení důkazu. Automatické zamítnutí by vyřadilo i platné vztahy. Sémantickou správnost má agent zkontrolovat proti konkrétní podmínce, rozhodnutí nebo události v implementaci a testech. U typu `triggers` musí zdroj skutečně spouštět cíl. Pouhé časové pořadí nestačí.

## Měření před implementací

Použili jsme 130 navržených vztahů z předchozího slepého testu a jejich nezávislé hodnocení jinými sessions stejného modelu. Pro návrh pravidla jsme vybrali účty, fakturaci a onboarding. Platby a úhrady faktur byly odložené pro kontrolu zvoleného pravidla. Hodnocení už vznikla v předchozí iteraci, nejde o další nezávislé lidské posouzení.

V první skupině obsahovalo 81 vazeb devět zamítnutých. Při kontrole všech `triggers` bychom jich našli jen tři a prověřovali 22 přijatých vazeb. Chybějící společná cesta v citacích obou dokumentů odhalila sedm, ale označila i 36 přijatých vazeb. Proto jsme otestovali podíl slov zdůvodnění přítomných v nadpisu nebo textu podpůrného bloku. Každé slovo počítáme jednou, bez ohledu na velikost písmen. Pravidlo vynechá slova kratší než čtyři znaky a zdůvodnění s méně než čtyřmi různými zbývajícími slovy.

| Hranice pro upozornění | Zachycené zamítnuté vazby | Označené přijaté vazby |
|---|---:|---:|
| Pod 20 % | 3/9 | 0/72 |
| Pod 30 % | 4/9 | 7/72 |
| Pod 40 % | 7/9 | 16/72 |
| Pod 50 % | 7/9 | 34/72 |

Zvolili jsme 40 %. Další zvýšení na 50 % pouze přidalo planá upozornění. Na odloženém vzorku označilo toto pravidlo 7 ze 49 vazeb. Z nich byly 3 zamítnuté a 4 přijaté. Čtyři ze sedmi skutečně zamítnutých vazeb kontrolou prošly bez upozornění. Parafráze, terminologie a jazyk textu výsledek ovlivňují. Test měřil anglická data.

## Ověření implementace

Na izolované kopii 259 dokumentů jsme zapsali všech 130 vazeb do aktuálních snapshotů. Při zápisu se vrátilo 30 upozornění. Následné čtení přes core `graphHealth` vrátilo stejný počet, z toho deset u zamítnutých a dvacet u přijatých vazeb. Jedno místní čtení včetně PostgreSQL trvalo přibližně 13 ms. Výsledek nezahrnuje síť a není odhadem produkční latence.

## Použití přes MCP

1. Zavolat `graph_health` s prázdným vstupem. Výchozí stránka má 20 položek, maximum je 50. Další stránka přijímá `offset` z předchozího `nextOffset`. Po změně grafu začít znovu od první stránky.
2. Celkové počty platí pro celý workspace. Nejprve řešit nenalezené nebo odstraněné dokumenty, neaktuální podporu, sporné bloky a nejisté důkazy. Každá vazba se započítá jen jednou. Poté projít slovní upozornění `weak_reason_match`.
3. Přes `read_context` otevřít slug, revizi a ID podpůrného bloku. Porovnat konkrétní tvrzení s cílem a s kódem. Na upozornění `relationshipWarnings` se agent může podívat také v detailu návrhu nebo ve výsledku přímého zápisu. Žádné skóre nemaže vazby a shoda slov neuděluje lidské ověření.

Opakovatelný test na anonymních datech pokrývá práh, zachování vazby, oddělení workspace, stránkování a přednost stavů důkazů.

```sh
pnpm --filter @specline/core exec vitest run src/graph-health.test.ts src/knowledge-graph.test.ts src/knowledge.test.ts
```
