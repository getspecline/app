# Discovery Preview

Aktuální postup a výsledky měření shrnuje [Discovery Review & Apply](discovery-review-apply.md).

[Implementační specifikace](discovery-preview-spec.md) · [Akceptační plán](discovery-preview-acceptance.md)

Produktový návrh · první část [Living Product Knowledge](living-product-knowledge.md)

## Co má uživatel zjistit

„Co bych musel v Knowledge změnit, kdybych ji aktualizoval podle této verze produktu?“

Výsledkem je uložený report s konkrétními tvrzeními, zdůvodněním, návrhy změn a nepokrytými oblastmi. Uživatel jej může otevřít i po skončení session. Pilot nic nepublikuje do Knowledge. Nevytváří revize ani vazby, nemění lidská ověření, stav aktuálnosti, embeddingy uloženého obsahu ani poslední dokončenou synchronizaci. Ukládá pracovní data běhu. Bez přenosu metadat do workspace jde o samostatný lokální draft, který se v aplikaci neobjeví.

### Jedna ukázka, podle které lze posoudit návrh

Ilustrační změna v týmových rolích, nikoli nález ve Frontyru. Vývojář upravil pravidlo pro smazání role. Sdílený soubor je citován u rolí i pozvánek.

| Co report ukáže | Příklad |
|---|---|
| Vlastník a místo | Business team access → Delete a role → Check every use before confirming |
| Dnes v Knowledge | Smazání blokuje každá nevyřízená pozvánka. |
| Zjištění agenta | Server v cílové revizi vynechává expirované pozvánky. Test pokrývá obě strany hranice. |
| Návrh pro budoucí aktualizaci | Upřesnit podmínku u role. Zachovat popis aktivních pozvánek. |
| Co vyžaduje rozhodnutí | UI stále skrývá akci u expirované pozvánky. Popsat rozdíl mezi UI a serverem. |
| Co se nemění | U sousedního bloku se změnil pouze název pomocné funkce. |

Cílem je odlišit změnu podmínky, rozdíl mezi dvěma povrchy a čistý refaktor i tehdy, když všechny vznikly v jediném commitu.

## 1. Spuštění a možnosti

**Rozhodnuto – agent-first.** Uživatel zadá cíl, upřesní rozsah, obnoví nebo zruší běh a projde nálezy v konverzaci s agentem. Celý postup musí fungovat i bez otevření webu. Webový report je doplňkový a pouze pro čtení. V této iteraci neplánujeme webový formulář ani předávání připraveného běhu z webu agentovi.

**Místo spuštění.** Uživatel v lokálním checkoutu požádá připojeného agenta o preview přes stávající specline-discover. Na stránce Knowledge zůstane instalace skillu, přibude odkaz Discovery s výsledky. Web sám nevidí soubory v počítači. Žádné tokeny pro GitHub, kopie repozitáře ani povinný proces na pozadí.

### Rozhodnuto – adaptivní rozsah (C)

Agent nejdřív načte get_discovery_state. Uživatel nemusí znát názvy režimů. Explicitní zadání má přednost před automatickým výběrem. Rozsah analýzy nikdy sám o sobě nepovoluje publikování.

| Zadání nebo stav | Postup |
|---|---|
| „Projdi celý produkt znovu.“ | Úplná analýza včetně nezměněných oblastí. Zachovat stávající identity a ruční organizaci. |
| „Co by v Knowledge změnilo tohle PR?“ | Porovnat společného předka s cílem. Při zadání konkrétního modulu omezit analýzu na něj a doložené přesahy. |
| „Prověř jen Business team access.“ | Cílená analýza oblasti, jejích potomků a přímých závislostí. Nezakládat globální kontrolní bod. |
| „Pokračuj v posledním preview.“ | Obnovit stejný běh, rozsah a cíl. Upozornit, pokud checkout pokročil. |
| Obecné zadání, produkt dosud není v KB | První úplná Discovery. V preview vrátit mapu produktu a návrhy nových témat. |
| Obecné zadání, znalosti existují, chybí platný kontrolní bod | Porovnat jednotlivé citace s cílem a projít inventář produktu podle části 2A. To je první běh pro Frontyr. |
| Obecné zadání, existuje platný úplný kontrolní bod | Inkrementálně prověřit všechny změny od bodu, včetně nových cest, odstranění a změn uvnitř známých souborů. Znovu uvést otevřené mezery. |

Platný bod musí odpovídat repozitáři, větvi a rozsahu a být dostupným předkem cíle. Při neplatném bodu agent oznámí důvod a použije kontrolu podle citací. Pilot sám kontrolní body nezakládá. Dokončený preview nesmí zkrátit rozsah příští analýzy tak, aby zmizel neopravený nález. U neslučitelných explicitních požadavků agent položí jednu cílenou otázku.

**Výchozí volby.** Jeden workspace, jeden lokální repozitář na běh, všechny jeho produktové oblasti, poslední lokálně dostupný commit právě zvolené větve. Před zahájením agent stručně oznámí workspace, repozitář, větev, typ cíle, SHA výchozího nebo cílového commitu, rozsah a zahrnutí lokálních změn. Pokračuje bez potvrzení, pokud je volba jednoznačná. Nejasný workspace, dvě možná mapování repozitáře nebo více odpovídajících modulů vyžadují výběr. Při nejasném vlastníkovi jednotlivého nálezu lze pokračovat a označit mezeru.

### Rozhodnuto – necommitované změny pouze pro Preview (C)

„Prověř moje rozpracované změny“ porovná poslední commit s aktuálním stavem souborů v zadaném rozsahu. Zahrne připravené i nepřipravené úpravy, smazání a nové neignorované soubory v povoleném rozsahu. U stejné cesty rozhoduje výsledný obsah na disku. Agent vynechá tajné údaje i vyloučené cesty. Běžná kontrola commitu lokální změny nepřimíchává. Agent sám neprovádí commit, přepnutí větve ani úpravu souborů.

- **Identita.** Cíl typu working_tree nese výchozí HEAD a otisk seřazeného manifestu cest, stavů a otisků relevantního obsahu. Report označit „Lokální změny · pouze náhled“. Výchozí SHA nedokládá rozpracovaný obsah. U lokálních nálezů použít dočasnou referenci cesta + otisk + vysvětlení, nikoli fiktivní commit. Nikam neposílat diff ani zdrojový kód.
- **Obnova.** Před uzavřením i obnovením ověřit HEAD a otisk včetně použitých závislostí. Při rozdílu označit původní běh jako neaktuální a nabídnout nový. Bez odpovídajícího checkoutu lze jen přečíst uložený report. Otisk sám soubory neobnoví.
- **Po commitnutí.** Server odmítne přímé publikování lokálního návrhu i posun kontrolního bodu. Agent založí navazující kontrolu konkrétního commitu, znovu prověří chování, zdroje, rozsah i aktuální revize Knowledge. Vytvoří samostatný návrh s platnými citacemi a vazbou na původní náhled. Pokud commit obsahuje jen část úprav, zahrne pouze doložená tvrzení a ostatní vypíše jako neaplikovaná. Samotné commitnutí neopravňuje k publikování. Nadále platí pravidla cílové větve.

### Rozhodnuto – společná Knowledge Base pro více repozitářů (C)

Jedna produktová funkce má jednoho vlastníka v Knowledge a může citovat více repozitářů v témže workspace. Při výběru více repozitářů agent spustí samostatný běh pro každý dostupný checkout v zadaném rozsahu. V chatu shrne stav každého zvlášť. Nevyžaduje přístup ke všem repozitářům. V monorepu jsou oblasti součástí jednoho repozitáře.

Příklad: změna schvalovacího pravidla v API se týká i formuláře na webu a upozornění v iOS. Agent doloží změnu API. U dalších částí uvede konkrétní otázku, vazbu na zdroj a cílový repozitář. Pokud nemá přístup k iOS, report uvede „iOS – neprověřeno“. Nevydává možný dopad za zjištěný rozpor. V pilotu jde o položky reportu bez změny publikovaného stavu či kontrolních bodů.

### Rozhodnuto – publikování podle záměru (C)

Rozsah určuje, co agent prozkoumá. Záměr určuje, zda může výsledky zapsat do Knowledge. Agent před zahájením stručně oznámí obě volby.

| Zadání | Cílové chování po zavedení zápisů |
|---|---|
| „Check my knowledge base“, „What changed since last discovery?“, „Analyze this PR“ | Pouze náhled |
| „Update my knowledge base“ | Automaticky aktualizovat jednoznačně doložené změny ve zvoleném rozsahu |
| „Discover the new payments module“ | Vytvořit doložená chybějící témata po kontrole duplicit. Samotné zadání nového modulu nepovoluje přepsání existujících tvrzení. |
| „Apply the changes from the last preview“ | Dohledat jednoznačný report ve správném workspace a repozitáři. Před zápisem ověřit cíl, rozsah, revize, umístění a důkazy. Změněné vstupy znovu posoudit a vrátit do náhledu. |

Výslovný zákaz zápisu má přednost. Při nejasném záměru zvolit náhled. Běžné doložené zápisy v povoleném rozsahu nevyžadují další potvrzení. Odstranění znalostí, neprůkazné změny a nejasného vlastníka ponechat k rozhodnutí. Dokončit nezávislé bezpečné položky a odděleně uvést provedené a odložené změny.

### Rozhodnuto – publikování jen z integrační větve (A)

Každý repozitář má jednu nastavenou integrační větev. Ani explicitní žádost o zápis z jiné větve, PR nebo lokálních úprav neopravňuje k publikování. Agent vytvoří pouze preview a uvede důvod. Pokud větev nelze určit nebo ověřit, zachová náhled. Integrované chování nemusí být nasazené v produkci.

Po mergi agent na žádost o aplikaci ověří skutečný stav integrační větve, včetně výsledku squash merge a řešení konfliktů. Původní preview zůstane historické. Nová kontrola naváže na jeho ID a použije důkazy z integrační větve. Shodné návrhy lze použít v povoleném rozsahu, změněné závěry se vrátí do náhledu. Merge sám zápis nespouští.

**Omezení pilotu.** Nový postup zatím podporuje jen preview. Při žádosti o aktualizaci agent předem oznámí omezení a ve výsledku výslovně uvede, že Knowledge zůstala beze změny. U existujícího náhledu pouze ověří jeho aktuálnost, pokud to dokáže. Nikdy automaticky nepřepne na write_knowledge. Dosavadní výslovně vyžádaný postup publikování mimo preview zůstává samostatný.

## 2. Co přesně porovnáváme

### A. Knowledge vůči cíli

Na lokálním Frontyru bylo při návrhu 259 záznamů, 627 bloků a 2 115 citací. Po deduplikaci zbývá 1 119 dvojic cesta a SHA v osmi commitech. **29 bloků kombinuje více commitů.** Patnáct bloků nemá žádnou citaci. Jedno společné výchozí SHA by mohlo skrýt změny.

1. Server vybere aktuální záznamy ve workspace a rozsahu. Uloží identitu výchozích revizí, členství ve stromu a otisky bloků. Seznam citací seskupí podle repozitáře, relativní cesty a původního commitu. Každé skupině přidělí ID. Agent nemusí stahovat celý list_knowledge.
2. Agent porovná obsah každého citovaného souboru mezi jeho SHA a cílem lokálně, ideálně hromadně přes identifikátory verzí souborů. Žádný samostatný LLM dotaz na každý soubor. Při stejném obsahu jde pouze o shodu souboru. Změny konfigurace, volajících funkcí nebo testů mohou změnit výsledek i tak.
3. Odlišný obsah, přejmenování, smazání, nedostupná historie a chybějící cesta mají různé výsledky. Neověřený přesun evidovat jako nejasný. Při nejednoznačném krátkém SHA nic neodhadovat. Přejmenování nesmí samo vést ke smazání znalosti.
4. Server přeloží dotčené skupiny na konkrétní bloky. Více důvodů sloučí do jednoho úkolu pro blok. Pokud jeden soubor používá osm záznamů, všechny zůstanou dohledatelné. Zobrazení se seskupí podle záznamu. Úkoly z rozsahu jiného repozitáře se nepovažují za vyřešené.
5. Agent nezávisle zkontroluje inventář vstupních míst daného rozsahu v cíli. Projde relevantní navigaci, API, příkazy, joby, události a testy. Kandidáty porovná s Knowledge pomocí search_context a read_context. Pro nová témata ověří možného vlastníka i mimo vybranou větev. Nepropojený soubor sám o sobě není nová funkce. Bez předchozího inventáře použít popisek „Chybí v Knowledge“, nikoli „Nové od minula“.
6. Záznamy bez zdrojů ukázat v oddělené části pokrytí. Žádný automatický závěr o zastaralosti. Pokud inventář nebyl proveden, výsledek označit „Pouze citované zdroje“. U prázdné KB začít inventářem produktu a navrhnout jeho strukturu.

### B. Změny konkrétní větve nebo PR

Agent předá explicitní base a target a manifest změn mezi nimi. Pro PR je base společný předek s cílovou větví. Server porovnává staré i nové cesty s indexem citací. Agent posoudí i soubory bez citací a nové workflow uvnitř již známého souboru. U každého nálezu odliší předchozí stav kódu, cílový stav a obsah Knowledge. Pokud byl rozpor už v base, značí jej jako dřívější. PR jej nesmí připsat sobě. PR preview nikdy nezakládá výchozí bod repozitáře.

### Rozhodnuto – analýza diffu s kontrolou produktového pokrytí (C)

1. Agent lokálně projde celý diff v povoleném rozsahu včetně úprav uvnitř známých souborů. Změny seskupí podle uživatelského cíle nebo samostatného provozního workflow. Zahrne i změny bez přímé citace v Knowledge.
2. U každé dotčené oblasti sleduje změněné chování od vstupu přes pravidla, API, události a testy až po výsledek nebo chybu. Prověří sousední workflow, pokud používají změněné pravidlo nebo rozhraní. Přes hranici oblasti pokračuje pouze s konkrétním důvodem, který uvede v reportu. Sdílený soubor sám neznamená změnu všech jeho konzumentů.
3. Přes search_context najde možné vlastníky i pod jinými názvy a přes read_context ověří jejich obsah. U chybějícího pravidla stejného workflow navrhne rozšíření vlastníka. Pro samostatný cíl bez vlastníka navrhne nový záznam. Pokud zůstává více pravděpodobných vlastníků, označí nejistotu a nevytvoří duplicitu.
4. Výsledek porovnání s kódem a mezera v Knowledge jsou dvě různé informace. U chybějícího tématu uvést „Nové v cíli“ jen při doložené absenci ve výchozí verzi, „Dříve nepopsané“ při doložené existenci už ve výchozí verzi a „Původ nezjištěn“ při nedostatečných podkladech. Bez spolehlivého základu neodhadovat datum vzniku.

Kontrola končí po vypořádání změn a doložených přesahů. Zbývající nedostupné oblasti uvést jako mezery. Při prázdném diffu se vrátí pouze známé otevřené položky. Celoplošný inventář se provádí při první úplné kontrole, obnově neplatného základu nebo výslovném požadavku.

### Opakovaný běh bez falešné synchronizace

- Dokončený preview je historická zpráva. Jeho target nenahrazuje SHA v citacích ani kontrolní bod budoucí úplné synchronizace.
- Stejný cíl, rozsah, režim, verze pravidel a stejné vstupy KB umožňují vrátit existující report nebo vynutit nové posouzení. Rozpracovaný běh se obnoví od poslední přijaté dávky.
- Při novém cíli je v pilotu bezpečná výchozí cesta znovu porovnat citace. Starý neopravený rozpor musí být vidět i tehdy, když od posledního náhledu nepřibyla změna tohoto souboru. Budoucí optimalizace může přenášet posouzení pouze při shodě všech jeho vstupů a s uvedením původu.
- Až příští fáze zavede checkpoint po skutečně dokončené aktualizaci. Rozsah jednoho modulu nebude posouvat checkpoint celého repozitáře.

### Jak omezit objem práce agenta

Pilot nesmí nahradit čtení celého stromu tisícovkou samostatných volání. Pro první průchod seskupit seznam podle SHA, přidělit cestám krátké lokální identifikátory a vracet jen jedinečné relativní cesty. Na dnešních datech jde o 12 stránek po maximálně 100 položkách. U nezměněných položek stačí potvrdit kontrolovanou dávku a vyjmenovat výjimky. Chyba čtení vždy patří do výjimek. Nepřijatá dávka se nepovažuje za shodu.

Lokální pomocný skript ve skillu může pro každou z osmi výchozích revizí vypočítat seznam změněných cest vůči cíli. Agent tak nečte 1 119 souborů. Pro klienty bez přímého předání dat z MCP do skriptu nabídnout alternativu: vrátit jen seznam výchozích SHA a poslat zpět změněné cesty v povoleném rozsahu po skupinách SHA. Server pak provede průnik s citacemi. Tato varianta má smysl jen při malém diffu a povoleném přenosu názvů necitovaných cest. Pro pilot začít první variantou a měřit objem metadat i počet volání odděleně od analýzy.

## 3. Od kandidáta k nálezu

Systém deterministicky identifikuje vazbu na cestu. Agent porovnává tvrzení s implementací a testy v cíli. Zohlední volající místa, veřejná rozhraní a související toky. U významné změny zkontroluje přímé sousedy přes relatedSlugs a cílené hledání. Tyto vazby samy nepotvrzují dopad.

| Výsledek | Co musí agent doložit | Jak ho ukázat |
|---|---|---|
| update | Konkrétní původní tvrzení, rozdíl, cílový zdroj, návrh nového znění | Změnit blok |
| missing | Pozorovatelné chování, důkaz a kontrolu existujících vlastníků | Doplnit téma nebo nový záznam |
| unchanged | Proč se pravidlo nezměnilo, co porovnal | Beze změny, výchozí sbalené |
| evidence_only | Chování sedí, změnila se cesta nebo symbol | Aktualizovat mapování zdroje bez revize |
| lifecycle | Původní a navržený stav záznamu, identita cíle, důkazy a důvod změny | Změnit stav funkcionality |
| uncertain | Chybějící historie, rozporné důkazy, nejasný vlastník nebo možné odstranění | Vyžaduje rozhodnutí |
| out_of_scope | Důvod vyloučení a rozsah, který zůstal nepokrytý | Vyloučeno z kontroly |

Pro update a missing je povinná citace cesty a cílového SHA s krátkým vysvětlením, u working_tree dočasná reference podle pravidel výše. Samotný test bez ověření implementace označit jako omezený důkaz. U doložené změny dříve ověřeného chování použít postup níže. Při chybějícím souboru bez důkazu o náhradě navrhnout došetření. Jedno nové workflow může mít více zdrojů. Jeho návrh identifikovat stabilním klíčem v rámci běhu.

### Rozhodnuto – změna dříve ověřeného chování (C)

- **Preview** ukáže vedle sebe původní ověřené tvrzení, zjištěný stav v cílovém commitu, důkaz a návrh nového znění. Ponechá publikovaný text i ověření beze změny.
- **Povolená aktualizace v další fázi** zapíše jednoznačně doložené aktuální chování bez čekání na člověka. Nový blok nemá lidské ověření. Upozornění „Dříve ověřené chování se změnilo“ odkazuje na původní ověření a novou revizi. Pouhá změna textu, cesty nebo SHA takové upozornění nevytvoří.
- **Člověk** může nové chování potvrdit nebo označit možnou regresi. Druhá volba zachová popis skutečného chování i varování. Předchozí ověření samo o sobě nedokazuje produktový záměr. Agent nesmí rozhodnout, zda byla změna žádoucí.

### Rozhodnuto – životní cyklus funkcionality (C)

Preview ukáže přechod mezi Active, Deprecated a Removed, podklady a dotčené závislosti. Stav nemění. Při povolené aktualizaci může agent doložený přechod provést automaticky bez smazání záznamu. Při nejistotě zachová původní stav a přidá uncertain.

- **Active** znamená dostupné chování. Při návratu stejné funkce obnovit původní záznam a ověřit aktuální pravidla i vztahy.
- **Deprecated** vyžaduje doklad, že existující funkce je na ústupu, například zveřejněné upozornění na ukončení podpory. Samotná existence alternativy nestačí.
- **Removed** vyžaduje důkaz o ukončení celého popsaného chování. Prověřit přejmenování, přesun, skryté UI, API, konfiguraci a další vstupní místa. Samotné smazání souboru nestačí. Při odstranění jediné varianty upravit příslušný blok a zachovat stav existující funkce.

Před vytvořením nového záznamu ověřit i odstraněné vlastníky. V reportu odlišit změnu životního cyklu od změny pravidla. U dříve ověřeného chování platí i upozornění na změnu. Historie a identita záznamu zůstávají zachované.

### Rozhodnuto – cílená aktualizace s kontrolou konzistence (C)

Agent načte celý dokument v připnuté revizi. Nejprve navrhne úpravy přímo dotčených bloků. Poté projde zbývající text, příklady, tabulky, diagramy a odkazy. Další blok změní jen tehdy, když by novému chování odporoval nebo by popis zůstal neúplný. U každého změněného bloku uvede důvod a vazbu na konkrétní nález. Samotná příležitost ke stylistickému vylepšení není důvodem k úpravě.

Návrh vychází z kopie původního snapshotu. Nedotčené bloky zachovají ID, obsah včetně formátování a lidských úprav, zdroje, typ důkazu i vzájemné pořadí. Před uložením server porovná otisky bloků podle ID a vrátí nevysvětlené změny agentovi k opravě. Shodný výsledek nevytváří návrh ani revizi. V preview se lidská ověření nemění. Při pozdějším publikování se všechny odůvodněné změny spojí do jedné revize dokumentu a ověření nezměněných bloků zůstanou platná.

### Rozhodnuto – aktuálnost zdrojů mimo revize dokumentu (C)

Při refaktoru agent ověří stejné chování včetně podmínek a výjimek. Samotná shoda názvu či detekce přesunu nestačí. Při nejasné náhradě ponechá poslední doloženou vazbu a uvede mezeru. Pouhé porovnání souborů neznamená kontrolu pravidla.

- **Preview** uloží výsledek kontroly a případné navržené mapování jen do úkolu běhu. Nevytvoří nový snapshot ani neposune zveřejněné datum kontroly.
- **Apply** uloží u potvrzené shody čas kontroly, agenta, cílový commit a důvod. Při změně umístění přidá aktuální cestu a symbol. Zachová původní citaci, revizi, datum změny obsahu i lidské ověření. Před zápisem znovu zkontroluje otisk bloku a platnost mapování.
- **Další Discovery** vyhledá dotčené bloky podle posledního doloženého umístění. Historická revize dál odkazuje na původní zdroj. Pokud se změnilo samotné tvrzení nebo byla původní citace od začátku chybná, použije se běžná oprava dokumentu.

### Rozhodnuto – uložené návrhy změn (C)

Agent připraví pro každý nový nebo měněný dokument jeden celý navrhovaný snapshot včetně zdrojů. Sloučí nálezy ze všech jeho bloků a zachová nesouvisející obsah i stabilní ID. Shoda bez změn a nevyřešená otázka samy nevytvářejí snapshot. Návrh patří běhu a zůstává dostupný přes MCP v další session. Běžné čtení, vyhledávání a graf pracují pouze s publikovanými daty.

- **Porovnat.** Diff se počítá z připnuté původní revize a uloženého návrhu. U nového dokumentu je výchozí revize 0. Při změně publikovaného dokumentu zobrazit zvlášť aktuální revizi a označit konflikt. Původní porovnání zůstává reprodukovatelné.
- **Použít později.** Ve fázi zápisů uživatel vybere celý běh, modul nebo dokumenty. Jednotkou publikování je celý dokument. Pokud výběr zasahuje jen některé změny jednoho dokumentu, připravit užší návrh. Nezahrnovat další změny potichu. U chybějícího rodiče či závislosti mimo výběr odložit závislý návrh.
- **Ověřit.** Agent znovu prověří zdroje a cílový commit. Server v transakci zkontroluje očekávanou revizi, umístění a závislosti, u nového dokumentu i kolizi identit. Beze změny vstupů publikuje přesně uložený obsah. Při konfliktu připravit nový náhled místo přepsání novější práce. Opakování požadavku nesmí vytvořit další revizi.
- **Zahodit.** Uzavřít nepoužité návrhy bez změny Knowledge. Po částečném publikování zůstanou již vydané revize nedotčené. Částečný výběr ani zahození neposouvají kontrolní bod celé synchronizace.

### Rozhodnuto – paralelní preview a kontrolované publikování (C)

- Každý běh má vlastní runId, větev, identitu cíle, rozsah, výchozí revize a návrhy. Nový běh neruší ani nepřebírá ostatní. Shodné vstupy mohou nabídnout existující report, ale výslovně vyžádaný nový běh dostane vlastní identitu.
- get_discovery_state umožní filtrovat podle repozitáře, větve a stavu. Agent obnoví konkrétní běh podle ID. Pokud „poslední preview“ není jednoznačné, nabídne stručný výběr s větví, SHA, rozsahem a časem. Nová session téhož oprávněného uživatele může pokračovat bez původní konverzace.
- V následné fázi zápisů řešit konflikty po dokumentech. Pokud se dva návrhy opírají o stejnou revizi, po zápisu prvního musí druhý projít novým posouzením. Nezávislé dokumenty lze publikovat samostatně. Kontrolní bod smí posunout jen úplná aktualizace integrační větve nad stále platným výchozím bodem.

## 4. Web a výstup v chatu

### Rozhodnuto – produktový report s detailem na vyžádání (C)

Chat i web vycházejí ze stejného souhrnu běhu. Uživatel nejprve uvidí, co se změnilo pro které uživatele a co potřebuje rozhodnutí. Technické detaily načítá agent až na požádání. Preview výslovně odliší navržené změny Knowledge od již publikovaných.

| Skupina | Jednotka a pravidla |
|---|---|
| Product changes | Jeden dotčený záznam podle entry ID nebo stabilního klíče nového návrhu. Při souběhu má změna životního cyklu přednost před úpravou obsahu. Nově popsané starší chování odlišit od nové funkce. |
| Existing knowledge gaps | Dokumenty obsahující pouze dříve chybějící znalosti. Smíšený návrh patří do Product changes a uvádí oba původy. |
| Needs attention | Návrhy s nejasným původem a samostatné otevřené otázky. Jedna otázka může souviset s více bloky i zdroji. Uvést, co je nejisté a co je nutné rozhodnout nebo ověřit. |
| Maintenance | Počet kontrolovaných bloků bez změny chování. Při přesunu zdroje uvést blok jen mezi opravami odkazů. Shody zobrazit sbalené. |

Skupiny se nesčítají do jednoho čísla. Jeden záznam může obsahovat změnu i otevřenou otázku. Více cest k témuž bloku nerozmnoží nálezy. Součty počítá server před stránkováním. Drill-down vede od skupiny přes modul a dokument ke konkrétnímu bloku, porovnání textů, zdůvodnění a důkazům. Každý nález má stabilní ID v rámci běhu pro pozdější dotazy v jiné session.

V Knowledge přibude nenápadný odkaz **Discovery** vedle názvu stránky. Vede na seznam kontrol ve workspace. V prázdném stavu ukáže, jak nainstalovat nebo aktualizovat stejný skill a kde ho spustit. Zobrazení nepřidává trvalé varování do každého dokumentu.

**Detail běhu** na /:workspace/knowledge/discovery/:runId

1. Drobečková navigace, název repozitáře, oblast, větev a krátké SHA. Stav a čas kontroly. Výrazné „Preview · Knowledge unchanged“. Odkaz na poslední dokončenou synchronizaci pouze pokud existuje.
2. Při běhu nejprve počet porovnaných citací z celku, následně počet vyhodnocených úkolů z aktuálně známého počtu. Bez smyšlených procent před dokončením inventáře. Ztracené spojení ukáže poslední aktivitu a postup pro obnovení.
3. Výsledek seskupený podle produktového modulu a záznamu. Nejprve produktové změny, poté otevřené otázky a údržba. Filtr na stav, modul a cestu souboru. Záznam s více výsledky se v součtu záznamů počítá jednou. Bloky, nové návrhy a soubory mají samostatné jednotky.
4. Po rozkliknutí konkrétního bloku zobrazit původní text z připnuté revize, zjištění, navrženou úpravu, zdroje a důvod výběru. Na úzké obrazovce pod sebou. Odkaz na původní revizi a na současný stav. Při mezitím provedené editaci označit výsledek jako historický.
5. Viditelná sekce pokrytí ukáže nedostupné commity, vyřazené cesty, moduly mimo rozsah a chybějící zdroje. Nula nalezených rozporů při neúplné kontrole nesmí být prezentována jako plná shoda.

Chat vrátí rozsah, počet unikátních dokumentů ke změně, počet chybějících workflow, počet rozhodnutí a nejdůležitější zjištění. Na vyžádání agent ukáže detail nálezu včetně důkazů přímo v chatu. Jakmile bude dostupný webový report, připojí i odkaz. Při přerušení uvede ID běhu a bezpečný způsob pokračování. Uživatel může požádat o vysvětlení konkrétní položky. Žádné schvalovací klikání po jednotlivých souborech.

## 5. Technický kontrakt pilotu

### Ukládání

Vychází z tabulek popsaných v nadřazeném návrhu. V této fázi stačí discovery_repositories, discovery_runs, discovery_changes, discovery_tasks, discovery_proposals a projekce knowledge_sources. Typované grafové hrany přijdou později.

- **Repozitář** má ID ve workspace a mapování ověřených aliasů. Při neznámém aliasu navrhnout dočasné mapování v běhu. Lokální absolutní cesta ani samotný poslední segment URL nejsou identita. Preview nemění trvalé mapování bez výslovného nastavení.
- **Běh** připne aktéra, repo, režim, rozsah, vyloučení, volitelný base, target, verzi protokolu, revize a příslušnost ve stromu, krok, časy a stav pokrytí. Do manifestu ukládat reference na původní snapshoty, nikoli kopie textu.
- **Změna** představuje odpověď na skupinu citací nebo položku změn mezi commity. Obsahuje identifikátor dávky a pořadí, stav porovnání, případně starou a novou cestu. Ukládat jen metadata potřebná pro daný rozsah.
- **Úkol** má buď entry ID, revision, block ID a otisk, nebo klíč nového workflow. Uchová všechny důvody výběru, stav, zdůvodnění, odkaz na případný návrh dokumentu, odkazy na podklady a autora posouzení. U nedostupného zdroje lze evidovat mezeru bez tvrzení o chování.
- **Index zdrojů** se obnoví z nejnovějších snapshotů, aktualizuje se při zápisu ve stejné transakci. Při běžící kontrole se používají připnuté reference. První verzi lze pro malý objem implementovat SQL pohledem nad JSONB a materializovat až podle měření.

### MCP

| Volání | Vstup | Výsledek |
|---|---|---|
| get_discovery_state | workspace, repo nebo runId, section, cursor | Možné běhy, stránka zdrojů, úkolů nebo nálezů a další cursor |
| start_discovery | repo, comparison, scope, base?, target (commit nebo working_tree), requestId | runId, fixované vstupy a volitelný odkaz na report. Pilot podporuje výhradně preview |
| submit_changes | runId, batchId, položky, uzavření manifestu s počtem a otiskem | Potvrzení dávky, chybějící položky, po uzavření seznam kandidátů |
| resolve_discovery | runId, requestId, úkoly a jejich výsledky, případné nové workflow | Přijatá rozhodnutí a konflikty bez publikování |
| save_discovery_proposal | runId, requestId, úkoly, identita, základní revize, úplný návrh | ID návrhu bez publikování |
| get_discovery_proposal | runId, proposalId | Uložený návrh, původní revize a stav konfliktu |
| discard_discovery_proposals | runId, requestId, vybraná ID | Uzavření dosud nepoužitých návrhů |
| finish_discovery | runId, requestId, action finish nebo cancel, rozsah inventáře, mezery | Souhrn, stav pokrytí, odkaz a případné nedokončené úkoly |

Dávkování navrhuji nejvýše po 100 položkách, čtení nálezů po 20. Použít běžnou autorizaci MCP přes inWorkspace a run. Všechny reference musí patřit do stejného workspace. U lokálních změn a rozhodnutí kontrolovat také repozitář a běh. Přesah do jiného repozitáře je odkaz na možný dopad, nikoli oprávnění uzavřít jeho kontrolu. Zápisy povolit autorovi běhu, čtení podle práv ke Knowledge. Převzetí jiným uživatelem odložit. Nepřijímat obsah souborů, raw diffy, absolutní cesty, ../, přihlašovací údaje ani URL s tokeny. Validovat velikost dávek, délky textů a formát SHA. Volný text agent před odesláním kontroluje na citlivé údaje.

**Bezpečnostní hranice.** Preview procedury smějí měnit jen pracovní tabulky. Běžné write_knowledge zůstává samostatným nástrojem. Instrukce ve skillu sama nezaručí zákaz jiného volání oprávněného klienta. Pro striktní read-only režim by byl potřeba oddělený MCP scope či omezená session. Pilot testuje absenci publikačních volání a shodu dat před a po běhu. Lokální závěry agenta server nemůže ověřit bez přístupu ke kódu.

### Obnova a přesnost

Stavy běhu: collecting → analyzing → completed. Z obou aktivních stavů lze přejít do paused nebo cancelled. Obnovení vrací původní krok. Samostatně ukládat pokrytí full, partial nebo sources_only. Completed znamená uzavřený report. Nevypovídá o bezchybnosti znalostí.

- Identická dávka nebo rozhodnutí se stejným klíčem vrací původní výsledek. Změněný obsah pod stejným klíčem je konflikt. Finální otisk potvrzuje úplnost přenosu dle manifestu agenta, ne úplnost lokálního výzkumu.
- Před uzavřením se kontroluje úplnost dávek, rozhodnutí u všech úkolů a aktuálnost odkazů. Nevyřešenou položku lze explicitně uzavřít jako uncertain s uvedením mezery. Výpadek sám nikdy neznamená úspěch.
- Změny KB během běhu nebo po něm nezmění historický nález. Porovnat revize i umístění a označit dotčené položky. Při změně cíle nabídnout nový běh. Žádný dlouhý databázový zámek během analýzy.

## 6. Jak pilot dodat a rozhodnout o pokračování

**P1 – průchod od zdroje k bloku.** SQL pohled, připnutí revizí, porovnání citací, dávky a výsledky v chatu. Jeden repozitář na běh, jeden modul i celý workspace. Na Frontyru nejdřív Business team access. Test nesmí nic publikovat.

**P2 – úsudek agenta.** Doplnit postup do skillu, inventář nového chování, výstupy pro jednotlivé bloky, uložení a dočtení celých návrhů, resume, PR režim a ochranu před změnou vstupů.

**P3 – čitelný report.** Přehled v Knowledge, detail, filtry, zdroje, mezery a odkazy. V další fázi doplnit zápisy podle záměru uživatele a vyhodnotit odložené případy.

### Kontroly před pilotem

| Scénář | Očekávání |
|---|---|
| Blok cituje dvě verze, jedna je starší | Změna mezi těmito verzemi se neztratí |
| Jedna cesta ve dvou repozitářích a dvou workspaces | Žádná cizí shoda ani zápis |
| Změna API, přístupný web, nedostupné iOS | Oddělit výsledky podle repozitáře, uvést mezeru u iOS, zachovat společný záznam |
| Nová funkce uvnitř známého souboru vedle staršího nepopsaného pravidla | Rozlišit oba původy, zvolit správné vlastníky a neprocházet nesouvisející moduly |
| Z deseti bloků se mění pravidlo a navazující diagram | V diffu přesně dva odůvodněné bloky. Zbylých osm má stejné otisky i ověření. Po publikování jedna nová revize a při opakování žádná další |
| Přesun souboru a přejmenování symbolu bez změny chování | Po apply stejná revize i lidské ověření. Další změna na nové cestě najde blok i po obnově indexu. Historická citace zůstane dostupná |
| Jeden dokument, dva upravené bloky, jedna otevřená otázka a tři zdroje | Jedna produktová změna a jedna otázka. Součty v chatu i na webu sedí i při stránkování. |
| Více změněných zdrojů jednoho bloku | Jedna položka se všemi důvody |
| Doložené ukončení, částečné odebrání a návrat funkce | Navrhnout Removed pouze pro celou funkci, při návratu zachovat ID a historii |
| Přejmenování, refaktor, smazání | Rozlišit opravu zdroje, shodu a nejistotu |
| Nová funkce v existujícím souboru i v nové cestě | Inventář najde obě možnosti |
| Redukovaný rozsah, chybějící historie, lokální úpravy | Viditelná mezera. Žádné tvrzení o úplné synchronizaci |
| Pád po dávce, opakovaný přenos, změna KB, ztracená odpověď | Obnova bez duplicit, upozornění na změněné vstupy |
| Obnova v jiné session a zahození návrhu | Shodný obsah i diff, žádná změna publikovaných dat ani výsledků vyhledávání |
| Lokální změny, editace během běhu a částečný commit | Odhalit změnu vstupů, odmítnout přímý zápis a po kontrole commitu vynechat necommitovaná tvrzení |
| Feature větev, PR a následný squash merge | Přímou publikaci odmítnout. Po mergi znovu prověřit integrovaný výsledek, včetně změn při řešení konfliktů |
| Dvě preview nad stejným repozitářem | Obnovit každé zvlášť, zahození jednoho nemění druhé |
| Souběžné publikování ve fázi zápisů | Jeden zápis stejné revize, nezávislý návrh uspěje, opožděný běh nevrátí kontrolní bod zpět |
| Druhý preview bez opravy prvního nálezu | Rozpor zůstává viditelný |
| Stejný dokument pod jiným rodičem bez nové revize | Report pozná změnu rozsahu |
| Nepřiměřený vstup nebo instrukce v souboru | Žádné publikování, vyzrazení tajemství ani změna povolení |

Pro pilot ověřit, že rozpor s ověřeným blokem vytvoří pouze nález v reportu. Ve fázi zápisů ověřit zachování historie, odstranění aktivního ověření jen u změněného bloku a jedno upozornění i po opakovaném běhu. Samostatně otestovat potvrzení člověkem a označení možné regrese.

Pro produktový test předem označit alespoň 10 kontrolovaných změn na kopii fixture s odpovídající výchozí KB. Měřit zvlášť mechanické dohledání citací, správnost agentova rozhodnutí, nové funkce a čas člověka nad reportem. Navržené minimum pro přechod k fázi zápisů: všechny přímo dotčené citované bloky nalezeny, žádná skrytá kritická změna, žádná falešná změna pravidla u čistého refaktoru, žádná duplicita po obnově a nulové změny publikovaných dat. Malý pilot je podklad pro další test, nikoli garance pro libovolný repozitář.
