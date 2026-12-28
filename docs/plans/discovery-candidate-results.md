# Discovery · regrese výběru kandidátů

**Výsledek.** Všech 33 zpracovaných historických změn prošlo přes MCP se stejnou sadou úkolů a důvodů, jakou nezávisle určil kontrolní výpočet. Z 1 502 změněných cest mělo 685 (45,6 %) přímou vazbu na Knowledge. Zbývajících 817 (54,4 %) vyžadovalo samostatné posouzení. Zachovat úkoly pro necitované soubory. Samotné citace by více než polovinu cest v tomto vzorku nepokryly.

## Vstup a výběr

Před porovnáním s Knowledge jsme přes GitButler vybrali 35 po sobě jdoucích commitů od společného základu Frontyru po linii prvních rodičů. Každý commit má svůj vlastní diff vůči prvnímu rodiči a samostatný běh nad stejným výchozím obsahem. Jde o nezávislé pokusy výběru kandidátů. Související produktové změny a opakované cesty v historii omezují statistickou nezávislost pozorování.

## Co změnil první průchod

Původní verze přenesla 29 z 35 manifestů. Přesná shoda platila pro všech 1 492 úkolů nad 1 223 cestami. Čtyři odmítnuté změny zmiňovaly soubor `.env.example`. Další dvě obsahovaly tři přejmenování bez původní cesty.

Po úpravě jsme zopakovali všech 35 vstupů s celkem 1 695 cestami a ověřili otisk původních 29 vstupů. Čtyři změny s 279 cestami nově prošly. Přenos metadat commitu připouští přesně název souboru `.env.example`. Nadřazená složka stejného jména a ostatní soubory z rodiny `.env` zůstávají blokované. Otisk pracovního stromu by vyžadoval čtení obsahu, proto ho skript při výskytu tohoto souboru mezi změnami nebo závislostmi odmítne.

Zbývající dvě změny se 193 cestami skript odmítl jako celek. GitButler u historických přejmenování ani v podrobném výstupu neposkytl výchozí cestu a `but diff` neznal tato historická ID jako dostupné cíle. Vyžadujeme doložené `oldPath` ještě před párováním citací. Bez původní cesty by se citace mohla chybně vyhodnotit jako shodná. Test rozbaleného skillu pokrývá odmítnutí i korektní přesměrování při dodání obou cest.

## Metoda

V dočasné PostgreSQL databázi jsme založili izolovanou kopii posledních revizí 259 dokumentů a provedli migrace. Zdrojové spojení dovolovalo pouze čtení. Kontrolní výpočet v JavaScriptu pro každý blok přímo z jeho JSON vybral citace stejného repozitáře s přesnou shodou cesty. Nepoužil SQL pohled ani aplikační postup výběru.

- Očekávaný blok se v běhu počítá jednou podle ID dokumentu a bloku. U něj porovnáváme kompletní množinu dvojic cesta a druh změny.
- Každá cesta bez citujícího bloku musí vytvořit právě jeden samostatný úkol se správným druhem změny.
- Pro každý běh jsme použili `start_discovery`, manifest distribuovaného skillu, `submit_changes` a všechny stránky úkolů z `get_discovery_state`. Každou dávku i uzavření manifestu jsme odeslali dvakrát pod stejným klíčem. Vyžadovali jsme stejnou odpověď, přesnou shodu identit a důvodů, žádné přebytky ani duplicity.

## Naměřené hodnoty

| Kontrola | Výsledek |
|---|---:|
| Zpracované změny s přesnou shodou | 33 / 33 |
| Změněné cesty včetně opakování mezi běhy | 1 502 |
| Upravené / přidané / smazané cesty | 1 172 / 317 / 13 |
| Úkoly pro citované bloky | 992 / 992 |
| Vazby bloku na konkrétní změnu cesty | 1 487 / 1 487 |
| Samostatné úkoly pro necitované cesty | 817 / 817 |
| Úkoly celkem | 1 809 / 1 809 |
| Neočekávané úkoly nebo duplicity | 0 |
| Běhy bez jediné shody citace | 4 |
| Běhy s více stránkami úkolů | 24 |
| Běhy s více datovými dávkami | 2 |

Napříč běhy se vyskytlo 967 různých cest a 364 různých bloků ve 166 dokumentech. Největší manifest měl 249 položek. Nejdelší seznam úkolů měl 308 položek. Celkem proběhlo 279 volání místního MCP handleru. Medián od startu po přečtení poslední stránky včetně opakovaných přenosů byl 137 ms, rozsah 113 až 336 ms. Měření nezahrnuje analýzu agentem, síť ani čtení historie. Kontrolní otisky dokumentů, snapshotů a ověření ve zdroji i kopii zůstaly stejné. Dočasná databáze byla odstraněna.

**Meze výsledku.** Poslední verze Knowledge nemusí odpovídat znalostem dostupným v době každého commitu. Srovnání ověřuje přesnost mechanického párování nad pevným vstupem. Neměří, kolik skutečných změn produktu agent objeví, zda má návrh správný význam, ani zda je vhodný k publikaci. Přejmenování zůstává v této sadě neověřené.
