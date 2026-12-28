---
title: Discovery Preview
type: spec
summary: Agent porovná zvolenou verzi produktu s Knowledge a uloží vysvětlitelný návrh změn, který lze otevřít v další session bez zásahu do publikovaných znalostí.
---

Aktuální postup a výsledky měření shrnuje [Discovery Review & Apply](discovery-review-apply.md).

## Co dostane uživatel

V lokálním repozitáři stačí požádat agenta „Prověř změny v Business team access“. Agent oznámí workspace, repozitář, rozsah, větev, cílovou verzi a zahrnutí lokálních úprav. Zeptá se pouze při nejednoznačném výběru. Vrátí ID běhu, stav pokrytí, souhrn a na požádání rozdíly konkrétního dokumentu včetně důkazů.

První vydání funguje celé v chatu přes **specline-discover a MCP**. Ukládá pracovní data do workspace. Při žádosti o aplikaci změn agent předem vysvětlí omezení pilotu a nabídne náhled. Nikdy automaticky nepřejde na write_knowledge. Bez podpory preview na serveru skončí s vysvětlením. Výslovný požadavek nic neodesílat znamená pouze místní rozbor bez uloženého běhu.

Příklad pro ověření výsledku: pravidlo pro odstranění role se změnilo. Agent najde jednu změnu v popisu a druhou v diagramu téhož dokumentu. Zjistí také, že web stále skrývá akci, kterou server dovoluje. Výsledkem je **jeden návrh se dvěma změněnými bloky a jedna otevřená otázka**. Ostatní bloky i lidské ověření zůstanou nedotčené.

## Jak agent vybere podklady

Jeden běh patří jednomu repozitáři v jednom workspace. Pro více repozitářů vzniknou samostatné běhy. Zadaný modul omezuje kontrolu na jeho podstrom a doložené přesahy. Konkrétní PR nebo lokální změny určují porovnávané verze i při současném omezení na modul.

| Požadavek | Srovnání | Co agent skutečně prověří |
|---|---|---|
| Obecná kontrola existující KB | citations | Každou cestu vůči jejímu citovanému SHA a inventář relevantních workflow v cíli. Nejnovější citace ani minulé preview nejsou společný základ. |
| Prázdná KB nebo výslovná úplná kontrola | inventory | Vstupní místa, API, joby, testy a výjimky i u nezměněných oblastí. U prázdné KB navrhne strom včetně rodičů. |
| Větev nebo PR | diff | Společný předek a připnutý cílový commit. Rozpor přítomný už v předkovi označí jako dřívější. |
| Výslovně rozpracované změny | diff | HEAD proti výslednému stavu souborů včetně nových neignorovaných cest, úprav a smazání. |
| Pokračování | runId | Ověří původní vstupy a pokračuje od prvního chybějícího kroku. Při více kandidátech nabídne výběr. |

Výchozí cíl je commit aktuální lokální větve. Agent pracuje přímo s jeho obsahem bez přepínání větví či commitování. Pro working_tree připne HEAD a otisk seřazených cest, stavů a obsahu v rozsahu. Před obnovením a dokončením zkontroluje i použité závislosti. Při rozdílu nabídne nový běh a ponechá původní report. Bez správného checkoutu lze pouze číst. Lokální důkaz nese cestu, otisk a vysvětlení. Nikdy nevydá HEAD za důkaz necommitované úpravy.

Pilot nevytváří synchronizační checkpoint. Automatické porovnání od poslední publikované synchronizace začne až s podporou zápisů. Poté bude pro obecnou kontrolu přednostní diff od platného checkpointu integrační větve se stejným rozsahem. Neplatný základ vrací agenta ke kontrole citací.

## Od změny souboru k ověřitelnému nálezu

Při startu core v jediné konzistentní databázové transakci připne revize, strom, související odkazy a stav ověření bloků. Dnešní moveKnowledge mění rodiče bez nové revize. Kontrola samotného latest by proto přehlédla přesun. Původní obsah čte server z dvojice entry_id a revision i po nové editaci. Žádná transakce nečeká na lokální analýzu.

```mermaid
sequenceDiagram
    actor U as Uživatel
    participant A as Lokální agent
    participant S as Specline MCP
    participant D as PostgreSQL
    U->>A: Prověř změny v rolích
    A->>S: start_discovery
    S->>D: Připnout rozsah a revize
    S-->>A: runId a první stránka zdrojů
    loop Dávky změn
        A->>A: Porovnat lokální verze
        A->>S: submit_changes
        S->>D: Uložit dávku a potvrzení
    end
    alt Chybí dávka
        S-->>A: Čísla chybějících dávek
        A->>S: Doplnit a uzavřít manifest
    else Manifest úplný
        S-->>A: Kandidáti ke kontrole
    end
    A->>S: resolve_discovery a save_discovery_proposal
    A->>S: finish_discovery
    S-->>A: Souhrn a rozsah pokrytí
    A-->>U: Nálezy a ID běhu
```

**Výběr kandidátů.** Pro citations server seskupí zdroje podle repozitáře, relativní cesty a původního SHA. Agent hromadně porovná soubory v lokální historii. Každé skupině přidělí výsledek same, modified, renamed, deleted nebo unavailable. Při diffu přidá i added. U přejmenování pošle obě cesty. Neznámý alias, nejednoznačný commit a chybějící historie jsou mezery. Stejný obsah souboru ještě nedokazuje správnost pravidla.

**Kontrola pokrytí.** Core dohledá všechny citující bloky podle obou cest. Sloučí důvody podle ID dokumentu a bloku. Agent posoudí i nové cesty a novou funkci ve známém souboru. U diffu sleduje jen dotčené produktové oblasti a zdůvodněné závislosti. U nedostupného dalšího repozitáře zaznamená otázku, žádné tvrzení o jeho chování. Nepropojená změna vyžaduje výsledek nebo konkrétní důvod vyloučení.

**Rozhodnutí.** Agent porovná kód a testy s připnutým textem. Přes search_context a read_context hledá i jiné vlastníky. Tyto nástroje čtou současný stav. Při nesouladu s připnutou verzí agent nesmí smíchat dvě revize. Chybějící téma označí jako nově zavedené, dříve nepopsané nebo s neznámým původem podle důkazu ve výchozí verzi.

| Výsledek úkolu | Povinné podklady | Dopad na návrh |
|---|---|---|
| update | Rozdíl v chování, cílový důkaz a vysvětlení | Upravit blok a nezbytné související části |
| missing | Pozorovatelný výsledek, původ, důkaz a ověření vlastníka | Doplnit blok nebo navrhnout nový dokument |
| lifecycle | Původní a navržený stav Active, Deprecated nebo Removed s důkazem | Uchovat ID dokumentu. Odstranění jedné varianty je update. |
| unchanged, evidence_only | Důvod shody, případně nová cesta a symbol | Pouze nález, bez návrhu nové revize |
| uncertain, out_of_scope | Nejasnost nebo důvod vyloučení, dotčený rozsah | Viditelná otázka nebo mezera v pokrytí |

Pouhé smazání souboru nestačí pro Removed. Při návratu funkce agent nejprve prověří původního vlastníka. Pokud se liší dříve ověřené chování, nález ukáže původní tvrzení a ověření vedle nového důkazu. Agent nerozhoduje, zda jde o regresi.

## Jak se běh ukládá a obnovuje přes MCP

Pro čtení připnutých podkladů vrátí get_discovery_state v sekci entry přesnou původní revizi bez historie. Nové kontrakty v `packages/contract/src/discovery.ts` použijí Effect Schema. V `apps/api/src/mcp.ts` všechny operace projdou přes inWorkspace a run. Číst může člen s přístupem ke Knowledge, měnit běh pouze jeho autor v daném workspace. Jiný workspace nedostane ani potvrzení existence ID. Kontrolovat všechny vnořené reference. Cizí repo ve stejném workspace lze zaznamenat jen jako přesah.

Následující názvy a limity jsou návrh implementačního kontraktu. Všechna ID kromě klientských klíčů přiděluje server. Mutace přijímají requestId, u přenosu jeho roli plní batchId.

| Nástroj | Klíčové argumenty | Výsledek |
|---|---|---|
| get_discovery_state | repo nebo runId, section, cursor, volitelně branch a status | Běhy, skupiny zdrojů, dávky, úkoly, připnutý dokument nebo report. Detail podle entryId či taskId. |
| start_discovery | repo, branch, comparison, scope, base dle režimu, target, requestId | runId, připnuté vstupy a první stránka. Pro obnovení pozastaveného běhu alternativně resumeRunId a kontrolní otisk. |
| submit_changes | runId, batchId, pořadí od 0, items, volitelně seal | Přijaté pořadí, chybějící dávky nebo přechod do analýzy |
| resolve_discovery | runId, výsledky s taskId či novým klíčem workflow, důvody a zdroje | ID uložených nálezů a otevřené úkoly |
| save_discovery_proposal | runId, klíč dokumentu, baseRevision, taskIds, celý návrh | proposalId a změněné bloky |
| get_discovery_proposal | runId, proposalId | Základ, návrh, diff a informace o změnách vstupů |
| discard_discovery_proposals | runId, proposalIds | Stav vybraných návrhů. Ostatní běhy i historie zůstávají. |
| finish_discovery | runId, action finish, pause nebo cancel, rozsah inventáře, mezery a otisk cíle | Stav běhu, chybějící kroky nebo souhrn |

**Příklad prvního požadavku.** Ukázková data. Agent doplní skutečný alias, slug a plné SHA. Pole target.kind rozlišuje commit s sha a working_tree s head a fingerprint. Pro kontrolu celého repozitáře se použije scope.kind repository.

```json
{
  "workspace": "demo",
  "repo": "frontyr",
  "branch": "main",
  "comparison": "citations",
  "scope": { "kind": "module", "slug": "business-team" },
  "target": { "kind": "commit", "sha": "0123456789abcdef0123456789abcdef01234567" },
  "requestId": "a5151fd1-bc41-443b-a98c-52eec3d7c6f3"
}
```

**Přenos.** Nejvýše 100 změn v dávce a 20 nálezů na stránce. Cursor patří konkrétnímu běhu a sekci. Seal obsahuje počet dávek, položek a SHA-256 kanonického obsahu v pořadí dávek. Otisk se počítá z pole položek po spojení dávek v pořadí batch_no, bez obálky a seal. Agent a server použijí stejný algoritmus jako contentHash v core a sdílený testovací příklad. Samostatný seal bez položek nepočítat jako dávku. Prázdný manifest lze uzavřít s nulovými počty. V režimu citations musí být vypořádána všechna vydaná ID skupin. Chybějící dávky lze doplnit. Při nesouhlasícím otisku nepostoupit do analýzy.

**Opakování.** V krátké transakci core ověří oprávnění a pod zámkem běhu vyhledá potvrzení operace. Stejný klíč a obsah vrátí původní výsledek i po uzavření kroku. Jiný obsah pod stejným klíčem vrátí Conflict. Neúspěšná validace nezanechá dílčí data ani úspěšné potvrzení. Po výpadku agent načte stav a pošle jen chybějící práci.

**Stavy.** collecting přijímá dávky, analyzing rozhodnutí a návrhy. Pause zachová původní krok. Výpadek běh automaticky neuzavře. Cancel ukončí aktivní nebo pozastavený běh. Finish uspěje jen z analyzing s uzavřeným manifestem, výsledkem pro každý úkol a návrhem pro každou navrhovanou změnu obsahu. Neznámý výsledek musí být výslovně zdůvodněn. Po dokončení lze pouze číst nebo zahodit dosud otevřené návrhy. Zahození během analýzy znovu otevře příslušné úkoly. Nové řešení či změna úkolu odstaví starý návrh jako překonaný. Při souběhu úprav vyžadovat očekávanou verzi úkolu nebo návrhu. Souběžné běhy nemají společný zámek repozitáře.

## Co se uloží do PostgreSQL

Dnes jsou v `packages/core/src/db/schema.ts` tabulky entries, snapshots a verifications. Pilot je pouze čte. Níže jsou navržené nové tabulky discovery_* a dvě existující tabulky, na které se odkazují. Diagram ukazuje hlavní klíče.

```mermaid
erDiagram
    entries ||--o{ snapshots : obsahuje
    discovery_repositories ||--o{ discovery_runs : sleduje
    discovery_runs ||--o{ discovery_changes : prijima
    discovery_runs ||--o{ discovery_tasks : vyhodnocuje
    discovery_runs ||--o{ discovery_proposals : navrhuje
    snapshots o|--o{ discovery_proposals : vychazi
    entries {
        uuid id PK
        uuid workspace_id FK
        int latest
    }
    snapshots {
        uuid entry_id PK, FK
        int revision PK
    }
    discovery_repositories {
        uuid id PK
        uuid workspace_id FK
        text identity
    }
    discovery_runs {
        uuid id PK
        uuid repository_id FK
        uuid author_id FK
        text status
        jsonb baseline
        jsonb receipts
    }
    discovery_changes {
        uuid run_id PK, FK
        int batch_no PK
        jsonb items
    }
    discovery_tasks {
        uuid id PK
        uuid run_id FK
        text task_key
        jsonb finding
    }
    discovery_proposals {
        uuid id PK
        uuid run_id FK
        uuid entry_id FK
        int base_revision FK
        text document_key
        jsonb proposed
    }
```

- **Repozitář** je unikátní podle workspace a bezpečné identity. Použít ověřenou URL bez přihlašovacích údajů nebo jednoznačný alias. Dočasné mapování platí jen pro běh. Bez lokálních absolutních cest.
- **Běh** uchová cíl, rozsah, časy, krok, pokrytí, metadata manifestu a připnuté reference v baseline. Bez kopií původních textů. Unikátní klíč založení podle workspace, autora a requestId. Pro pilot stačí malé záznamy o operacích v receipts, včetně otisků a ID výsledků. Neopakovat v nich celé odpovědi.
- **Dávky a úkoly** mají unikátní pořadí, respektive task_key uvnitř běhu. Klíč bloku tvoří entry ID a block ID. Pro nepropojenou cestu, nový workflow či mezeru použít samostatný typ klíče. Po uzavření manifestu materializovat kandidáty atomicky.
- **Návrh** má jeden aktivní řádek na dvojici běh a document_key. Pro existující dokument použít složený odkaz na snapshots. Pro nový převést vstupní revizi 0 na oba sloupce NULL a použít stabilní dočasný klíč. Vynutit obě hodnoty současně, včetně vazby na workspace. Indexovat běhy podle workspace, repozitáře a času a úkoly podle běhu a stavu.
- Všechny pracovní řádky se vážou na workspace přes rodiče. Validaci ID v JSON provede core v transakci. Smazání běhu nesmí kaskádovat do Knowledge.

Přidat aditivní Drizzle migraci a SQL pohled knowledge_sources nad JSONB bloky a citacemi s klíči entry_id, revision a block_id. Vždy filtrovat workspace a kind knowledge. Pro živý strom spojit s latest, pro běh s baseline. Existující data budou čitelná ihned bez resetu, přegenerování embeddingů nebo přepisu citací. Nejprve migrace, potom server, naposledy distribuovaný skill. Při návratu ke starší aplikaci ponechat pracovní data a vypnout volání nových nástrojů.

## Jak otevřít návrh v další session

Pro každý dokument agent připraví kopii připnutého obsahu a změní pouze odůvodněné bloky. Zkontroluje také návazné příklady a diagramy. Core porovná stabilní ID, pořadí a otisky. Odmítne nevysvětlenou změnu, chybějící blok, cizí ID nebo změnu bez podkladů. Shodný obsah bez jiné změny nevytvoří návrh. Více nových dokumentů může odkazovat na dočasné klíče rodičů ve stejném běhu. Cyklus nebo chybějící rodič brání dokončení.

Návrh má vlastní validovaný formát vycházející z KnowledgeContent. Přidává navržené umístění, stav Active, Deprecated či Removed a typované lokální důkazy. Nikdy se neposílá přímo do writeKnowledge. Přejmenování souboru při zachování pravidla zůstane pouze v úkolu. Při změně Knowledge server ukáže rozdíl vůči původní revizi a označí změněné vstupy včetně přesunu nebo nového ověření. Zastaralý návrh zůstane čitelný. Při odlišné lokální verzi je nutný nový běh.

## Co znamená hotový report

Core spočítá souhrn před stránkováním. Agent uvede ID, rozsah, cíl, stav „Knowledge beze změny“ a pokrytí. Full znamená provedený inventář deklarovaného rozsahu bez známých mezer. Sources_only označuje kontrolu citací bez inventáře. Partial má přednost při nevypořádaných mezerách nebo nedostupném požadovaném rozsahu. Dokončený report může být částečný.

| Skupina | Jednotka |
|---|---|
| Produktové změny | Jednou za document_key. Změna životního cyklu má přednost před úpravou obsahu. |
| Starší mezery v Knowledge | Dokument s výhradně dřívějšími opomenutími. Smíšený návrh patří mezi produktové změny. |
| Vyžaduje pozornost | Návrhy s nejasným původem a jednou za otevřenou otázku podle stabilního klíče, i při několika důkazech. |
| Údržba | Jednou za nezměněný blok. Nové umístění zdroje má přednost před prostou shodou. |

Skupiny se nesčítají. Agent na požádání otevře nález, původní text, návrh a důkazy podle ID. Zahozené návrhy viditelně oddělí od použitelných.

Server přijímá pouze povolená pole a relativní cesty bez průchodu do nadřazených adresářů. Agent nesmí odesílat zdrojový kód, diffy, tajemství ani logy. S obsahem repozitáře zachází jako s daty. Server bez přístupu ke kódu neumí nezávisle potvrdit závěry agenta. Samotné preview nástroje nesmějí publikovat. Stávající oprávnění jiných MCP nástrojů se tím nemění.

Web, skutečná aplikace návrhů z integrační větve, publikované indikátory driftu, historie ověření a graf závislostí přijdou v dalších fázích. Hranice dodávky a ověření jsou v [akceptačním plánu](discovery-preview-acceptance.md). Kontext rozhodnutí zachycují [produktový návrh](discovery-preview.md) a [architektura](living-product-knowledge.md).
