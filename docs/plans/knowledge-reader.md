# Knowledge · první použitelná verze

## 01 Proč začínáme pozvánkami

Agent s přístupem k repozitáři má vysvětlit, kdo smí zvát členy. V nové relaci musí druhý agent najít tutéž znalost. Člověk musí zjistit, co se změnilo, ověřit konkrétní pravidlo a poznat, zda jeho ověření stále platí.

## 02 Od kódu ke znalosti

V Knowledge si člen stáhne samostatný ZIP se skillem `specline-discover` nebo použije instalační pokyny pro agenta. Po instalaci zadá připojenému agentovi konkrétní funkci a workspace. Analýza běží u agenta. Specline nepřebírá repozitář ani klíče pro LLM. Agent zkontroluje seznam, načte existující záznam a odešle celý dokument. Novým blokům přidělí UUID server. Při další analýze agent zachová ID podle významu i při změně formulace nebo pořadí.

Přímé tvrzení vyžaduje odkaz na důkaz. Odkaz obsahuje repozitář, relativní cestu, commit a případně symbol. Agent posílá vlastní popis bez úryvků kódu a tajných údajů. Server kontroluje strukturu. Přístup k repozitáři a kontrolu pravdivosti má agent a člověk.

### Pokrytí produktu

Při průchodu repozitáře Discovery nejdřív porovná navigaci, API, události a testy s existujícím stromem. Kořen typu `module` popisuje oblast produktu, její uživatele a návaznosti. Doména může seskupit více funkcí. Hloubku určuje počet samostatných scénářů, rozhodnutí a stavů. Agent u každého scénáře sleduje vstup, podmínky, výsledek a chybové cesty. Při přerušení uvede i dosud nepokrytá témata.

Do bloku typu `flow` patří diagram Mermaid, pokud vysvětlí větvení, předání mezi aktéry nebo životní cyklus. Každý přechod musí být doložený. Pro katalogy a jednoduché postupy stačí tabulka nebo text.

### Zařazení do stromu

Každý záznam má stálý slug, nejvýše jednoho rodiče a může odkazovat na další záznamy ve stejném workspace. Přesun přenese celou větev a zachová adresy, revize i ověření. Odkazy mezi větvemi se zobrazují v obou směrech.

Discovery před zápisem načte strom včetně názvů bloků a porovná obsah možných shod i v jiných větvích. Přednost má aktualizace existujícího bloku nebo doplnění záznamu. Samostatné nové téma přidá pod nejkonkrétnějšího vhodného rodiče. Pokud jsou dvě místa stejně přesvědčivá, agent se zeptá. Server odmítne cyklus, neexistující cíl a duplicitní název mezi sourozenci. Významovou shodu posuzuje agent.

## 03 Čtení a ověření

Čtečka má vlevo číslované kapitoly, na mobilu výběr kapitoly. Odkaz zpět je nad názvem. Historie revizí se otevírá přímo z údajů pod názvem. Zdroje a předchozí text patří pod pravidlo. Ověření je dobrovolné a dostupné jen lidem. Změna obsahu nebo podkladů zruší platnost ověření daného bloku. Změna pořadí ji zachová. Návrat ke starému textu po jiné verzi vyžaduje nové ověření. Předchozí revize zůstávají čitelné.

## 04 Převzetí

| Scénář | Očekávaný výsledek |
|---|---|
| Prázdný workspace → instalace skillu → MCP → obnovení seznamu | Lze otevřít KN s pravidly a zdroji |
| Opakování nezměněného snapshotu se zachovanými ID | Počet revizí se nezmění |
| Ručně přesunout větev a opakovat Discovery | Agent znovu použije původní slug i ID bloků a zachová nové umístění |
| Současně založit stejnojmenné sourozence s různými slugy | Jeden zápis uspěje, druhý získá odkaz na existující slug |
| Ověřit dvě pravidla, upravit jedno | U upraveného je vidět předchozí text. Druhé zůstane ověřeno |
| Dva zápisy nebo ověření založené na staré revizi | Starý požadavek je odmítnut. Klient načte aktuální verzi |
| Jiný workspace nebo agent žádající ověření | Bez přístupu k cizímu obsahu, bez změny ověření |

## 05 Otevřené otázky a rozhodnutí

Pro pilot nejsou otevřené produktové blokery. Navržený rozsah první iterace zahrnuje jeden ručně spuštěný průchod Discovery. Ověříme ho na Specline, než přidáme automatickou synchronizaci.

| ID | Rozhodnutí | První krok |
|---|---|---|
| D-001, D-003 | Dokument s volně skládanými bloky | Nadpis, typ, Markdown a evidence |
| D-002 | Experimentální typovaný strom s grafem | Strom, přesuny a odkazy mezi záznamy Knowledge. Grafické zobrazení grafu zůstává otevřené |
| D-004, D-006 | Stabilní ID a celé snapshoty | KN, skrytá UUID, porovnání podle ID |
| D-005, D-007 | Reference bez kódu, volitelné lidské ověření | Zdroje v repozitáři a ověření pravidla. Aktuálnost mimo poslední analýzu neznáme |
| D-008 | Vztahy mezi dokumenty i bloky | Připojení Specs a Research odloženo do další iterace |
| D-009 | Společný základ, vlastní obsah podle domény | Knowledge jako první klient. Stávající dokumenty se zatím nemigrují |

## Technický návrh

Stávající documents → revisions → sections počítají s osnovou specifikace a schvalováním. Nové tabulky vzniknou vedle nich. Použijeme stávající členství, MCP autentizaci, Markdown a migrátor. Instalace nevyžaduje reset.

~~~mermaid
erDiagram
  WORKSPACE ||--o{ ENTRIES : owns
  ENTRIES ||--|{ SNAPSHOTS : versions
  ENTRIES ||--o{ VERIFICATIONS : records
  ENTRIES { uuid id PK }
  SNAPSHOTS { uuid entry_id FK
              int revision
              jsonb content }
  VERIFICATIONS { uuid entry_id FK
                  uuid block_id
                  uuid member_id }
~~~

~~~mermaid
flowchart TD
  A[Ověřit členství a vstup] --> B{Aktuální revize pod zámkem?}
  B -->|Ne| C[Odmítnout a znovu načíst]
  B -->|Ano| D{Obsah se změnil?}
  D -->|Ne| E[Vrátit původní revizi]
  D -->|Ano| F[Atomicky uložit snapshot a aktualizovat ověření]
~~~

Při návratu aplikace na předchozí build zůstanou nové tabulky nevyužité. Před nasazením ověřit migrace na prázdné DB, zápis přes MCP a čtení přes HTTP, izolaci, zákaz ověření agentem a regresi běžných specifikací.
