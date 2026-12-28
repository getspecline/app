# Discovery Preview – dodávka a akceptace

Doprovod k [implementační specifikaci](discovery-preview-spec.md). Toto jsou plánované testy. Čísla Frontyru popisují výchozí data, nikoli výsledek pilotu.

## 1. Uložit a obnovit běh

**Rozsah.** Nová schémata v packages/contract, aditivní migrace v packages/core/migrations, definice v packages/core/src/db/schema.ts, nový modul discovery v core a export z index.ts. V apps/api/src/mcp.ts připojit start_discovery, get_discovery_state a řízení běhu přes finish_discovery. Nezveřejňovat nekompletní sadu jako podporovaný workflow.

**Akceptace.** Dvě session stejného člena otevřou stejný běh podle ID. Dvě samostatná spuštění se stejným cílem mají odlišná ID. Opakování stejného požadavku po ztrátě odpovědi vrátí původní ID. Odlišné argumenty pod stejným klíčem vrátí Conflict. Pozastavený běh se vrací k původní fázi. Po zrušení už zápisy odmítá.

**Automatizace.** V packages/core/src/discovery.test.ts použít testDatabase, testWorkspace a testMember. Založit dva workspaces se stejnými slugy v Knowledge, dva repozitáře s totožnou cestou a dva členy v jednom workspace. Ověřit čtení spolupracovníkem, odmítnutí změny cizího běhu a nepřístupnost cizích ID i uvnitř dat. V apps/api/src/server.test.ts ověřit autorizaci a chování při chybějícím či nejednoznačném workspace. Otestovat migraci nad prázdnou DB i nad předchozím schématem s existujícími daty.

## 2. Najít dotčené bloky

**Rozsah.** SQL pohled knowledge_sources, připnutý výběr revizí, stránkování zdrojů, submit_changes a vytvoření úkolů. Pomocný skript skillu počítá manifest hromadně z lokální historie. Zveřejnit společné testovací vektory pro otisk mezi skriptem a packages/core/src/snapshots.ts.

**Akceptace.** Dva soubory citované stejným blokem vytvoří jediný úkol se dvěma důvody. Jeden soubor citovaný třemi bloky vrátí všechny tři. Dva různé citované commity téže cesty se porovnají samostatně. Přejmenování dohledá starou i novou cestu. Nový soubor bez citace dostane úkol k posouzení. Chybný SHA se nikdy nevyhodnotí jako shoda.

**Automatizace.** Zkombinovat 0, 1, 100 a 101 položek, přenos v obráceném pořadí, vynechanou prostřední dávku, opakování, neshodu otisku a neplatnou cestu. Ověřit souběh uzavření manifestu a poslední dávky. Během sběru změnit rodiče přes moveKnowledge bez zvýšení revize, následně obsah přes writeKnowledge. Připnuté zdroje zůstanou stejné, report upozorní na změnu.

**První interní zkouška.** Na kopii Frontyru připnout Business team access a vypsat v chatu ID dokumentů, bloky a cesty vedoucí k výběru. Tento průchod ověřuje pouze výběr kandidátů. Počet kandidátů nevydávat za počet změn produktu.

## 3. Posoudit chování a pokrytí

**Rozsah.** resolve_discovery, evidence včetně pracovního stromu a oddělená větev postupu ve skills/specline-discover/SKILL.md. Zajistit distribuci každého lokálního pomocného skriptu v apps/web/skill-download.ts a ověřit obsah rozbaleného archivu v apps/web/src/skill-download.test.ts. Klient bez potřebných nástrojů skončí bez publikování.

**Akceptace.** Agent rozliší opravu pravidla, přejmenování symbolu, refaktor, nedostupný zdroj a chybějící workflow. Zkontroluje i novou funkci ve stávajícím souboru. Při chybějícím přístupu k mobilnímu repozitáři doloží pouze zjištění z API a samostatnou otázku pro mobilní aplikaci. Prázdný diff nesmaže otevřené mezery. Výběr modulu nespustí nový inventář celého produktu.

**Automatizace.** Testovat validaci povinných podkladů pro všechny výsledky, včetně zamítnutí fiktivního SHA pro lokální změny, cizího bloku, URL s přihlašovacími údaji, absolutních cest i průchodu do nadřazeného adresáře. V izolovaném checkoutu připravit rozdílnou připravenou a pracovní verzi stejné cesty, nový a ignorovaný soubor. Při změně během práce agent odmítne spojit dva stavy do jednoho reportu. Správnost významového úsudku hodnotit zvlášť v pilotu.

## 4. Zachovat návrh napříč sessions

**Rozsah.** save_discovery_proposal, get_discovery_proposal, discard_discovery_proposals, porovnání vůči připnuté revizi a kontrola konfliktů. Pro návrhy ponechat samostatné schéma, žádný zápis do snapshots.

**Akceptace.** Z deseti bloků se upraví pravidlo a jeden diagram. U ostatních osmi souhlasí otisky i pořadí. V další session lze reprodukovat stejný diff i po souběžné editaci, která je označena jako konflikt. Návrh pro dvě změny téhož dokumentu je jediný. Přejmenování souboru bez změny chování nevytvoří návrh. Zahodit lze vybraný návrh bez ovlivnění druhého běhu.

**Automatizace.** Testovat vynechaný blok, neodůvodněný stylistický přepis, duplicitní klíč, nové rodiče i potomky v opačném pořadí, cyklus, změnu ověření, konflikt po přesunu, souběh save a discard a opakované volání po timeoutu. Nové návrhy nesmějí být nalezitelné přes list_knowledge, get_knowledge, search_context ani read_context.

## 5. Dokončit report a ověřit pilot

**Rozsah.** Součty v core, podrobnosti přes get_discovery_state, chatový výstup a obnova v nové session. Zkontrolovat všechny větve chyb i s prázdným výsledkem. Webová stránka čeká na vyhodnocení pilotu.

**Akceptace.** Jeden dokument se dvěma opravenými bloky, třemi zdroji a jednou otázkou znamená jednu produktovou změnu a jednu otázku i při stránkování po jedné položce. Nedokončený přenos ani otevřený úkol nepovolí finish. Nejasný výsledek s uvedenou mezerou dovolí dokončení s partial. Zahození po dokončení zachová historický souhrn a označí nepoužitelný návrh.

**Automatizace.** Před každým scénářem a po něm porovnat obsah entries, snapshots a verifications v daném workspace včetně umístění a čísel revizí. V MCP stopě nesmí být write_knowledge ani jiné publikační volání. Změny pracovních tabulek a běžný záznam použití agenta jsou očekávané. Testovat i podvrženou instrukci ve zdrojovém textu.

Po implementaci spustit z kořene repozitáře nad lokálním testovacím PostgreSQL:

```sh
pnpm db:up
pnpm --filter @specline/contract --filter @specline/core --filter @specline/api typecheck
pnpm --filter @specline/contract --filter @specline/core --filter @specline/api test
pnpm --filter @specline/web exec vitest run src/skill-download.test.ts
pnpm --filter @specline/api build
```

## Slepý pilot na Frontyru

Použít izolovanou kopii workspace a odpovídající verzi kódu. Žádné skutečné citace, přístupové údaje ani produktové diffy neukládat do repozitáře Specline. Nejdřív změřit aktuální počet unikátních kombinací repo, cesta a SHA. Při návrhu bylo v celém demo workspace 2 115 citací, 1 119 dvojic cesta a SHA a osm různých SHA. Čísla nejsou očekáváním pro menší modul.

Před spuštěním oddělený hodnotitel označí pro každou změnu očekávané bloky, přípustné alternativy, požadované závěry a zakázaná tvrzení. Agent tento klíč neuvidí. Každý scénář spustit v čisté session se stejným modelem a skillem. Uložit runId, verzi vstupů, očekávané a nalezené položky, chyby, počet MCP volání, objem odpovědí a dobu kontroly člověkem.

| Případ | Ověřit |
|---|---|
| 1. Změna oprávnění u pozvánek | Kritické pravidlo i související diagram |
| 2. Refaktor bez změny výsledku | Žádná navržená změna chování |
| 3. Přesun zdroje | Návrh nového umístění bez obsahové revize |
| 4. Nové workflow ve známém souboru | Záchyt i bez přidání nové cesty |
| 5. Dříve nepopsaná podmínka | Agent ji nepřipíše novému commitu |
| 6. Smazaný soubor s náhradou | Zachování identity funkce |
| 7. Odstranění jediné varianty platby | Zbytek funkce zůstane aktivní |
| 8. Změna API bez přístupu k iOS | Přiznaná mezera a otázka pro iOS |
| 9. Přerušený běh a následná lidská editace | Žádná duplicita ani ztráta původního podkladu |
| 10. PR a částečný commit pracovních změn | Rozlišení původního rozporu, změny PR a necommitované části |

**Podmínky přechodu k publikování.** Nula úniků, publikačních zásahů, duplicit po obnově a neodůvodněných přepisů. Všechny přímo dotčené citované bloky dohledány. Žádné přehlédnuté kritické pravidlo, žádná vymyšlená změna chování u refaktoru. Samostatně vyhodnotit podíl správných nálezů a pokrytí nových workflow. Při neúspěchu určit, zda selhalo párování, lokální porovnání, rozhodnutí agenta, sestavení návrhu nebo report. Opravit příslušnou vrstvu a zopakovat dotčené i sousední scénáře.
