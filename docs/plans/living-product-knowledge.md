# Živá produktová znalost

Aktuální postup a výsledky měření shrnuje [Discovery Review & Apply](discovery-review-apply.md).

Návrh architektury pro další iteraci Specline • 28. 12. 2026

## Rozhodnutí o způsobu práce

**Agent-first pro celou iteraci.** Discovery, posouzení rozporů, správa vztahů i analýza dopadů probíhají přes lokálního agenta a MCP. Uživatel zadává cíl, vybírá rozsah a řeší nejasnosti v konverzaci. Web slouží k prohlížení historie, výsledků a důkazů. První krok rozpracovává [Discovery Preview](discovery-preview.md).

**Adaptivní rozsah Discovery (C).** Agent vybírá postup podle zadání a pokrytí produktu. První běh mapuje produkt, další s platným kontrolním bodem prověřují všechny změny. Existující znalosti bez kontrolního bodu vyžadují porovnání citací a inventář. Uživatel může zadat konkrétní oblast, PR nebo úplnou kontrolu. Volba rozsahu neuděluje oprávnění k zápisu.

**Publikování podle záměru (C).** Kontrola, analýza PR a nejasné zadání vedou k náhledu. Po zavedení zápisů agent na žádost o aktualizaci nebo vytvoření znalostí automaticky publikuje doložené změny v povoleném rozsahu. Před aplikací náhledu znovu ověří vstupy. Odstranění znalostí a neprůkazné změny ponechá k rozhodnutí. Doloženou změnu dříve ověřeného chování zveřejní s upozorněním. První pilot pouze připravuje náhled.

Navrhuji jeden společný model pro dvě uživatelské akce. **Aktualizovat Knowledge** spustí agent v lokálním repozitáři. **Zjistit dopad změny** funguje ještě před prvním řádkem kódu. Drift Detection je součást aktualizace, Knowledge Graph poskytuje vysvětlitelné vazby pro obě akce. AI Spec Reviewer, automatické opravy specifikací, webhooks a plošné sledování repozitářů jsou mimo tuto iteraci.

Specline funguje i bez přístupu ke GitHubu, bez další databáze a bez serverového LLM. Mezi dvěma spuštěními nezná novou verzi kódu. V UI proto vždy ukazujeme rozsah, commit a čas poslední kontroly. Agentovy závěry evidujeme odděleně od lidského ověření.

## Výchozí stav

Lokální demo Frontyru při návrhu obsahovalo 259 záznamů, 627 bloků a 391 položek v relatedSlugs. V blocích bylo 2 115 citací na 1 119 různých cest v jednom repozitáři z osmi commitů. Jediný soubor byl citován až osmi záznamy. Patnáct bloků nemělo zdroj. To je důvod deduplikovat práci po blocích a nevydávat nejnovější citaci za kontrolu celého repozitáře.

- `packages/core/src/knowledge.ts` ukládá celý dokument s expectedRevision. Při změně obsahu bloku ruší jeho lidské ověření. Přesun ve stromu je nezávislý na revizi.
- `packages/contract/src/knowledge.ts` již má stabilní ID bloku, typ důkazu, cestu, commit, symbol a vysvětlení. Zachováme je včetně původních SHA.
- `packages/core/src/context.ts` seskupuje výsledky podle záznamu. Zachováme E5, přesný klíč a fulltext. Specifikace a research se dále čtou přes search_documents a get_document.
- `skills/specline-discover/SKILL.md` dnes vyžaduje celý strom, ruční rekonstrukci pokrytí a kontrolu duplicit. Pro úplnou Discovery to zůstane. Inkrementální běh využije uložené úkoly a cílené hledání.

## Hranice odpovědnosti

| Vrstva | Co vlastní |
|---|---|
| Lokální agent | Identifikaci repozitáře, kontrolu historie, porovnání dvou commitů, čtení implementace a testů, produktový význam změn a návrh textu |
| MCP v apps/api | Autorizaci workspace, validaci vstupů a velikostí, stránkování a odkazy na podklady |
| packages/core a PostgreSQL | Neměnné revize, index citací, kontrolní body, stav běhů, rozhodnutí, validaci vztahů a omezený průchod grafem |
| Web | Přehled kontrol a mezer, zdroj změny, historii, vazby a navigaci na důkazy |

Do Specline odchází pouze schválený rozsah metadat, relativní cesty, SHA, zdůvodnění a produktová tvrzení. Žádné diffy, obsah souborů, absolutní cesty, přístupové údaje ani lokální logy. Uživatel může vyloučit citlivé cesty. Vynechaný rozsah musí být viditelný. Přednost má přesná vazba na důkaz, následně ověřený vztah. Sémantická podobnost slouží pouze k hledání dalších kandidátů.

## 1. Aktualizovat Knowledge

### Více repozitářů s produktovými souvislostmi (C)

Workspace sdílí strom, dokumenty a produktové vztahy. Každý repozitář má vlastní identitu, běhy a kontrolní bod. Jedna citace náleží jednomu repozitáři, jeden blok může kombinovat více citací napříč repozitáři. Soubory párovat podle ID repozitáře a relativní cesty. SHA různých repozitářů nelze navzájem porovnávat jako společnou časovou osu.

V režimu apply agent po doložené změně založí pro každý konkrétní přesah navazující úkol s cílovým repozitářem, zdrojovým nálezem, blokem, důvodem a otázkou. Stejnou kombinaci cíle, zdrojového nálezu a bloku uložit pouze jednou. get_discovery_state vrátí otevřené úkoly pro cílový repozitář i při prázdném diffu. Uzavře je až posouzení v tomto repozitáři s vlastním cílovým SHA a důkazem. Preview pouze navrhuje přesahy.

Dokončenou kontrolu API lze po vypořádání místních úkolů uzavřít a posunout její kontrolní bod i při nedostupném iOS. Předání musí být trvale uložené. Kontrolní bod iOS se nemění a pokrytí společného tvrzení zůstává částečné. Pokud nelze oddělit lokální závěr od neověřené části, ponechat tvrzení otevřené. Při souběžných zápisech do stejného dokumentu respektovat expectedRevision a zachovat cizí důkazy i závěry.

### První připojení

1. Agent nabídne mapování existujících identifikátorů zdrojů na stabilní ID repozitáře ve workspace. Ukládáme bezpečnou adresu bez přihlašovacích údajů nebo lokální alias. Dva repozitáře se stejným názvem neslučujeme automaticky.
2. Z aktuálních snapshotů sestavíme index citací. Agent dostane po dávkách unikátní dvojice cesta a citovaný commit. Lokálně porovná obsah dané cesty v citovaném a cílovém commitu. Stejný obsah je důkazem shody souboru, ještě ne správnosti celého tvrzení.
3. Pro první úplný kontrolní bod agent navíc projde inventář relevantních vstupních míst, testů a nových funkcí. Kontrola samotných citací by nové funkcionality minula. Pokud projde jen vybraný modul, zaznamená se dílčí kontrola bez posunu celého repozitáře.
4. Nedostupný commit, nespojený alias či chybějící důkaz zůstane viditelnou mezerou. Umožníme doložit chování znovu z dostupného cíle. Nový výchozí bod bez kontroly by vytvářel falešný dojem aktuálnosti.

### Další běh

Agent zafixuje cílový commit nebo identitu lokálního náhledu. V první verzi sledujeme jednu integrační větev na repozitář. Rozpracované změny a jiné větve lze analyzovat jen jako náhled. Pro publikování musí agent číst soubory v cílové revizi. Pokud to nedokáže, výsledek nepublikuje. Po přepsání historie nebo změně rozsahu vyžadujeme nové porovnání a obnovení výchozího bodu.

1. Lokálně spočítat změny od poslední úplné kontroly. Přenést manifest po dávkách s pořadím, starou a novou cestou a stavem added, modified, deleted nebo renamed. Uzavření manifestu kontroluje počet položek a otisk celku.
2. Server spojí obě cesty s indexem zdrojů v daném repozitáři. Změny více souborů patřící stejnému bloku vytvoří jeden úkol s více důvody. Nové a nespárované soubory vždy dostanou úkol pro posouzení nového chování. Agent kontroluje i nové funkce uvnitř již citovaných souborů. Formátování a generované soubory lze vyřadit s důvodem.
3. Agent přečte dotčené záznamy a místní testy. Pokud se změnilo chování, prověří i přímé závislé záznamy. Další krok jen s konkrétním důvodem. Změna souboru sama nešíří drift po grafu.
4. U každého úkolu uloží výsledek. Změny stejného dokumentu seskupí do jednoho úplného write_knowledge. Zachová cizí bloky, stabilní ID, pořadí a ruční umístění. U nové funkce nejdřív hledá existujícího vlastníka. Zmizelý soubor nikdy automaticky nemaže dokumentaci.
5. Dokončení znovu ověří aktuálnost vyhodnocených vstupů, všechny dávky a vypořádání úkolů. Teprve pak může úplná aktualizace integrační větve atomicky posunout kontrolní bod. Report rozliší změny, potvrzené shody, nové záznamy, vyloučení a nevyřešené mezery.

### Hledání nových funkcionalit (C)

Inkrementální Discovery kombinuje celý diff v povoleném rozsahu s kontrolou pokrytí dotčených produktových oblastí. Agent prověří související workflow, API, testy a konkrétní závislosti. Rozliší nově zavedené chování, dříve nepopsané chování a nejasný původ. Před vytvořením záznamu vyhledá existujícího vlastníka. Do úkolu uloží důvod rozšíření rozsahu, podklady pro určení původu a návrh umístění. Nesouvisející oblasti při běžné aktualizaci znovu nemapuje.

### Cílená aktualizace s kontrolou konzistence (C)

Agent zkontroluje celý dokument včetně diagramů a příkladů. Upraví přímo dotčené bloky a jen ty navazující části, které by po změně byly chybné nebo neúplné. Každou úpravu spojí s nálezem. Server porovná navržený snapshot s výchozí revizí podle stabilních ID a otisků bloků. Neodůvodněné změny vrátí k opravě. Nedotčené bloky zachovají obsah, pořadí i ověření. Jednotkou verzování zůstává celý dokument.

### Publikování pouze z integrační větve (A)

Pravidlo platí i pro dílčí publikaci, která neposouvá kontrolní bod. Ve fázi zápisů musí server pro změny z Discovery včetně přímého write_knowledge vyžadovat publikační běh s připnutým commitem a nastavenou integrační větví daného repozitáře. Před zápisem ověří shodu s aktuální konfigurací a odmítne chybějící běh, preview i jinou větev. Při změně nastavení je nutná nová kontrola. Původní PR preview nelze povýšit pouhým přepsáním názvu větve. Agent ověří stav po integraci lokálně. Server bez přístupu k repozitáři kontroluje deklarované údaje, příslušnost commitu k větvi nedokáže nezávisle potvrdit.

### Lokální změny pouze pro Preview (C)

Výslovně vyžádaný náhled rozpracovaných změn používá typ working_tree. Návrhy s dočasnými odkazy na lokální důkazy nelze publikovat ani použít k posunu kontrolního bodu. Po commitnutí vzniká navazující kontrola s vlastní identitou a ověřenými citacemi skutečného commitu. Původní report zůstává historický. Podrobnosti v [Discovery Preview](discovery-preview.md).

### Paralelní preview a kontrolované publikování (C)

- Více běhů nad stejným repozitářem může souběžně analyzovat různé i stejné cíle. Každý má vlastní runId, větev, identitu cíle, výchozí revize Knowledge a stav návrhů. Žádný dlouhodobý zámek repozitáře.
- Každý požadavek má idempotentní klíč v rámci workspace, operace a běhu (při založení podle autora a requestId). Opakování stejného požadavku vrací uložený výsledek, jiný obsah se stejným klíčem je konflikt.
- Přerušený běh pokračuje nad původním cílem. Uložené změny zůstávají viditelné, průběh je označen jako částečný. Zrušení neposouvá kontrolní bod ani nevrací zpět již publikované revize.
- Zápis snapshotu, aktualizace indexu a uzavření konkrétních úkolů proběhnou v jedné krátké transakci. Žádná transakce nečeká na agenta. Při souběžné editaci vrátit konflikt a vyžádat nové přečtení. Po ztrátě odpovědi číst stav běhu.
- Dokončení pod zámkem kontroluje původní checkpoint, aktuální otisky bloků a nově dotčené citace. Běh s otevřenými úkoly je partial. Explicitně evidovaná mezera musí zůstat v dalších bězích viditelná i při prázdném diffu. Úplná kontrola jednoho repozitáře nepokrývá ostatní zdroje téhož bloku.
- Při publikování zkontrolovat stav návrhu a expectedRevision pod zámkem dokumentu. První platný zápis uspěje. Druhý se stejným základem nesmí přepsat změny prvního. Odložit jen konfliktní návrh a jeho závislé návrhy, pokračovat s nezávislými. Při souběhu publikování a zahození smí uspět pouze jeden přechod stavu návrhu.
- Posun kontrolního bodu je oddělená operace. Pod zámkem repozitáře porovnat i výchozí generaci kontrolního bodu. Pokud ji jiný běh mezitím změnil, zachovat již publikované revize a vyžádat nové vyhodnocení od aktuálního bodu. Při prvním založení platí stejná podmínka pro dosud prázdný bod. Preview, PR, jiná větev a částečný výběr kontrolní bod neposouvají.

## 2. Drift Detection

| Situace | Zobrazení | Zápis |
|---|---|---|
| Bez kontrolovatelného zdroje | Nezjištěno | Evidovat mezeru nebo doplnit důkaz |
| Změněná cesta nebo soubor | Ke kontrole | Otevřít úkol, zachovat text i ověření |
| Refaktor bez změny chování | Zkontrolováno k SHA | Uložit posouzení mimo snapshot |
| Prokázaný rozpor | Rozpor s kódem | Připojit důkaz a důvod, označit v kontextu |
| Opravené tvrzení | Aktualizováno | Nová revize celého záznamu |
| Možné odstranění bez dostatečného důkazu nebo nejasný vlastník | Vyžaduje rozhodnutí | Ponechat historii, žádné automatické mazání |

Rozlišujeme sílu důkazu direct/inferred/unknown, lidskou verifikaci a výsledek kontroly proti kódu. Stav je odvozen pro aktuální otisk bloku a příslušné zdroje. Převládá doložený rozpor, pak nevyřešená změna, pak mezera. Záznam ukáže součty. U částečného pokrytí nesmí nést plošný stav „aktuální“.

### Aktuálnost zdrojů mimo revize dokumentu (C)

Při nezměněném chování se výsledek kontroly ukládá do discovery_tasks. Pro každou dotčenou citaci evidovat repozitář, ID a otisk bloku, identitu původní citace, poslední doloženou cestu a symbol, kontrolovaný SHA, čas, agenta a důvod. Přesuny navazují na původní citaci i při opakovaném přejmenování. Projekce knowledge_sources využívá pouze aplikovaná rozhodnutí pro odpovídající otisk. Starší opožděný běh nesmí přepsat novější mapování. Přímá oprava původně chybné citace v dokumentu zůstává změnou obsahu.

Web i read_context oddělí původní citaci od aktuálního umístění. Last updated vychází z revize obsahu, Last checked z poslední dokončené kontroly chování, Verified by výhradně z lidského ověření. Dílčí kontrola se uvádí u konkrétního bloku a repozitáře. Datum kontroly celého záznamu se neposune, pokud proběhla kontrola jen části zdrojů.

### Změna dříve ověřeného chování (C)

Preview pouze zobrazí rozdíl. Při povolené aktualizaci agent popíše doložené chování v cílovém commitu a zachová informaci o odchylce. Posouzení, zda změna byla žádoucí, probíhá odděleně. Nejasný důkaz nestačí k přepsání pravidla.

Před zrušením aktivního ověření uložit v téže transakci jeho historii včetně ověřujícího, času, původní revize, ID a otisku bloku. U změny chování propojit tuto historii s novou revizí, důvodem, důkazy a během. Zápis musí být idempotentní. Při souběžné změně ověření znovu načíst stav pod zámkem. Nová verze se nestane automaticky ověřenou.

Web, search_context, read_context a trace_impact předají otevřené upozornění i odkaz na předchozí důkaz. Člověk může potvrdit aktuální chování nebo označit možnou regresi. Označení regrese nepřepíše dokumentaci zpět ani nepotvrdí nový obsah. Další kontrola shody s kódem toto upozornění sama neuzavře.

### Životní cyklus funkcionality (C)

Stav Active, Deprecated nebo Removed je nezávislý na aktuálnosti dokumentace a lidském ověření. Uložit jej do revize celého záznamu s důvodem a odkazy na důkazy. Starší revize bez pole číst jako Active pro účely kompatibility. Při aktualizaci bez pole zachovat uložený stav. Doložený přechod může agent při povoleném zápisu provést automaticky, i přímo z Active do Removed. Historii ani vazby nemažeme. Hromadně nepřenášet stav na potomky. Při návratu téže funkce použít původní identitu a novou revizi.

Strom, list_knowledge a search_context standardně ukazují Active a viditelně označené Deprecated. Removed zahrnout jen na výslovný požadavek přes filtr v UI nebo includeRemoved v MCP. Filtrovat před řazením a limitem, včetně přesných shod. Zachovat dostupnost aktivních potomků i při skrytém rodiči. Přímé čtení historického záznamu musí uvést stav a revizi. Discovery před založením nové položky kontroluje i Removed.

Při trace_impact zachovat upozornění na vazbu z aktivní funkce k odstraněnému cíli i bez zapnutí historických výsledků. Ukázat identitu a důvod k prověření. Vazba sama nepotvrzuje regresi. Testovat filtrování v obou režimech vyhledávání, opětovnou aktivaci a průchod přes skrytého rodiče.

## 3. Knowledge Graph

Uzlem je existující Knowledge entry. Hrana má směr, slovní důvod a dokládající blok ve zdrojovém záznamu. První slovník je malý.

| Zdroj → cíl | Význam | Kam jít při změně cíle |
|---|---|---|
| A requires B | A potřebuje podmínku B | Prověřit A |
| A governed_by B | B určuje pravidla pro A | Prověřit A |
| A triggers B | A spouští B | Prověřit smlouvu mezi A a B v obou směrech |

Příklad k ověření v produktu: přijetí pozvánky → requires → platná role. Při změně role procházíme příchozí hranu. Obrácenou hranu neukládáme. Strom a relatedSlugs zůstávají pro navigaci. Ze stávajících 391 odkazů nesmíme automaticky odvodit 391 závislostí.

Vztahy se ukládají u vlastníka v jeho snapshotu jako volitelné pole. Staré snapshoty čteme jako bez typovaných vazeb. Vynechání pole při aktualizaci zachová existující vazby, explicitní seznam je úplná náhrada. Použít stabilní ID cíle a bloku, ne text názvu. Při změně důkazu zneplatnit jeho dřívější podporu, u odstranění bloku vyžadovat vypořádání vazby. Nepovolit cizí workspace, vlastní smyčku ani duplicitu. Cykly mezi více uzly jsou legitimní. Ověření bloku člověkem se na vztah automaticky nepřenáší.

## 4. Impact Analysis

Uživatel může položit otázku přes MCP nebo zahájit psaní specifikace. Agent při významné změně pravidel nejdříve provede následující postup.

1. Vyhledat vlastníky přes search_context, ověřit obsah přes read_context. U nejednoznačné změny vymezit scénáře odděleně.
2. Zavolat trace_impact nad potvrzenými ID. Server vrací konkrétní cesty s typem, směrem, zdrojem, revizí, důkazem a stavem kontroly. Výchozí hloubka 1, maximum 2, limit 30 uzlů, detekce cyklů a informace o ořezu. Při více cestách zachovat důvody a nezdvojovat výsledky.
3. Dohledat schválené specifikace odděleně. Agent lokálně ověří riziková místa. Samostatně popíše přímé dopady, možné nepřímé dopady, nejistoty a rozhodnutí. Sporný důkaz, pouhá podobnost nebo obecný odkaz nesmí samy sloužit jako potvrzený dopad.
4. Bez hran nabídnout cílené sémantické hledání a přiznat neúplné pokrytí. Prázdný graf neznamená nulový dopad. Výstup je v chatu, zápis do specifikace pouze na výslovný pokyn.

## Datový model v PostgreSQL

Názvy jsou pracovní. Všechny entity jsou oddělené podle workspace, včetně složených cizích klíčů a vazeb mezi repozitáři a dokumenty.

| Tabulka | Podstatná data a omezení |
|---|---|
| discovery_repositories | ID, workspace, identita, aliasy, větev, otisk rozsahu, poslední úplný commit, generace kontrolního bodu a čas |
| discovery_runs | repo, režim, větev, výchozí generace kontrolního bodu, base SHA, cíl commit (SHA) nebo working_tree (HEAD a otisk), rozsah, stav, autor, klíč požadavku, otisk manifestu, časy |
| discovery_changes | běh, pořadí, druh, cesty před a po, vypořádání. Unikátní pořadí v běhu |
| discovery_tasks | běh, cílový repozitář, volitelný zdrojový nález a běh uzavření, entry a block ID pokud existují, otisk vstupu, důvody, stav, rozhodnutí, vysvětlení, reference na výslednou revizi |
| discovery_proposals | Běh, cílový dokument nebo klíč nového tématu, základní revize, umístění, úplný návrh snapshotu, otisky vstupů, vazby na úkoly, stav a případná publikovaná revize |
| verification_history | Historie ukončených ověření včetně zdrojové revize a otisku. U změny chování také vazba na následnou revizi, důkaz a stav posouzení člověkem. |
| knowledge_sources | Obnovitelná projekce aktuálních citací. Repo, cesta, entry, revize, blok, otisk, symbol, citovaný SHA. Index podle repo a cesty |
| knowledge_edges | Obnovitelná projekce vztahů z aktuálních snapshotů. Zdroj, cíl, typ, revize, dokládající blok a otisk. Index pro oba směry |

Historii kontrol a změn cest čteme z rozhodnutí v discovery_tasks. Při obnově indexu se aplikují i doložená přejmenování. Projekce lze smazat a sestavit znovu bez ztráty historie. Pro první objem stačí běžné SQL dotazy a omezený průchod v core. Grafová databáze, vektorová databáze ani další služba nejsou potřeba.

## API a uživatelská rozhraní

| MCP | Účel |
|---|---|
| get_discovery_state | Připojené repozitáře, základ, rozpracovaný běh a stránkované úkoly |
| start_discovery | Založit nebo obnovit běh, výchozí režim preview |
| submit_changes | Idempotentní dávka manifestu a uzavření poslední dávky |
| resolve_discovery | Uložit výsledek kontroly bez změny textu, případně mezeru nebo spor |
| save_discovery_proposal, get_discovery_proposal, discard_discovery_proposals | Uložit, přečíst či zahodit návrhy mimo publikovanou Knowledge |
| write_knowledge | Pro publikování z Discovery povinný běh z integrační větve, vazby na úkoly a volitelné typované vztahy |
| finish_discovery | Závěrečná kontrola, report, dokončení nebo zrušení |
| trace_impact | Pouze čtení, navázané dokumenty a vysvětlitelné cesty |

**Uložené návrhy (C).** Preview uchovává pracovní stav běhu a celé navrhované snapshoty odděleně od Knowledge. Další session může zobrazit původní diff a zahodit návrhy. Ve fázi zápisů lze po ověření vstupů použít všechny nebo vybrané dokumenty bez opětovného generování. Konfliktní návrh se vrací k posouzení. Samotné preview nesmí změnit obsah, publikované indikátory driftu, vztahy ani checkpoint. Přechod do apply vyžaduje explicitní uživatelský záměr a nové ověření vstupů. search_context a read_context doplnit o stručné varování a čas kontroly. Pro úlohy agenta stránkovat výstupy a nezatěžovat každý dotaz celým grafem.

**Produktový report s detailem na vyžádání (C).** Core počítá ze stejného běhu souhrn pro chat i web. Samostatně uvádí produktové změny podle dokumentu, starší mezery, otevřené otázky a údržbu podle bloku. Přes ID běhu a nálezu lze v další session načíst porovnání, zdůvodnění a důkazy bez opakování Discovery.

Web v první verzi ukáže na stránce Knowledge poslední kontrolu podle repozitáře, otevřené úkoly a přehled výsledků běhu. Detail bloku nabídne důkaz a stav, detail záznamu příchozí i odchozí vztahy. Web nepředstírá přístup k lokálnímu checkoutu. Pro aktualizaci ukáže návod k použití Discovery skillu v klientovi. Interaktivní mapu celého produktu odložit.

## Pořadí dodání a kritéria

1. **Pilot pouze pro čtení.** Obnovitelný index citací, mapování repo, první porovnání, stav běhu a náhled dopadu změněných cest. Na Frontyru ukázat přesná KN, bloky a důvody. Pilot nepublikuje změny.
2. **Bezpečná aktualizace a drift.** Přidat rozhodnutí, kontrolní body, obnovu, opravy přes write_knowledge a přehled změn. Stejný běh podruhé musí vytvořit nula duplicit a nula nadbytečných revizí.
3. **Typované vztahy.** Začít jediným modulem s dobře ověřitelnými vazbami, například role a pozvánky. Ověřit oba směry, změnu důkazu, historii a přesuny.
4. **Dopad před psaním.** trace_impact, rozšíření psacího skillu a slepý test proti dnešnímu E5 bez grafu. Přidat další moduly až podle výsledků.

### Testovací plán

- V oddělené PostgreSQL databázi založit dva workspaces se stejnými slugy a dvě repo se stejnou cestou. Zkusit přístup přes cizí run, ID, blok a hranu. Žádný únik ani cizí zápis.
- Na malé historii commitů pokrýt refaktor, změnu pravidla, přejmenování, smazání, nový soubor, novou funkci ve starém souboru, nedostupný SHA, přepsanou historii a dílčí modul. Ověřit konkrétní úkoly i to, co se změnit nesmí.
- Přerušit přenos manifestu, zápis a dokončení. Opakovat dávky, simulovat dvě změny téhož bloku, ztracenou odpověď a editaci člověkem. Zkontrolovat neměnnost starých revizí a checkpointu nedokončené práce.
- Znovu sestavit oba indexy. Výsledky včetně přejmenovaných cest se musejí shodovat. U cyklu, více cest a ořezu musí být výsledek konečný a vysvětlitelný.
- Před měřením na Frontyru nezávisle označit očekávané změny a dopady u alespoň deseti historických změn. Použít kopii KB odpovídající výchozímu commitu, aby agent neviděl budoucí stav. Kde snapshot chybí, použít kontrolovanou změnu na kopii. Oddělit přesnost výběru kandidátů od správnosti agentova závěru. Měřit zmeškané závislosti, falešné poplachy, počet aktualizovaných revizí a tokeny. Kritické pravidlo bez důkazu nebo ztracená změna blokují automatické publikování.
