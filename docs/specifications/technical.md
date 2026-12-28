# Technická úplnost podle dopadu změny

[Znalostní báze](README.md) · [Šablony](templates.md) · [Review](review.md)

Začni kontrolami T1 až T3. Z dalších vyber ty, kterých se změna dotýká. U rizikových oblastí dolož, proč se některá kontrola neuplatní. Kde už existuje platný kontrakt, uveď jeho verzi a popiš rozdíl.

## T1 · Potřeba a hranice řešení

- Kdo změnu potřebuje a kdo je jí dotčen bez vlastní akce? Co dnes umí, co mu chybí a podle čeho pozná zlepšení?
- Které produkty, kanály, zákazníci, verze a závislé týmy jsou v rozsahu? Co zůstává stejné? Kdo potvrdil hranici mezi systémy?
- Která omezení jsou závazná a odkud pocházejí? Které předpoklady mohou řešení zneplatnit? Kdo a kdy je ověří?
- Je rozsah proveditelný při známých závislostech? Pokud je potřeba nejdřív upravit platební službu, přiřaď závislost přímo k dotčenému toku.

**Výstup.** Ověřitelný cíl a jasné hranice. Uživatelský výsledek odliš od kritéria konkrétní dodávky. Například bezpečné delegování plateb je cíl. Zamítnutí platby z nepovoleného účtu je jedno z jeho kritérií.

## T2 · Jednotlivý požadavek a důkaz

Požadavek musí odpovídat doložené potřebě, být nutný, jednoznačný, srozumitelný, dostatečně úplný a ověřitelný. Ptej se, zda by dvě implementace mohly splnit jeho znění a přesto dát uživateli různé výsledky v relevantní situaci. Následující příklad vychází z [R26 a popisu odmítnuté platby](../../design/spec-goal/permissioning.md#r26--check-before-calling-a-provider).

| Položka | Příklad pro R26 |
| --- | --- |
| Zdroj a účel | Permissioning, revize 3, zamezení nepovolené platbě |
| Podmínka a akce | Člen vidí účet, ale nemá právo zahájit platbu faktury z něj. Odešle požadavek přímo. |
| Pozorovatelný výsledek | Požadavek je zamítnut před voláním poskytovatele. |
| Další kontrola toku | Nevznikne požadavek na schválení ani provedená platba. |
| Metoda a důkaz | Integrační test ověří zamítnutí, počet volání poskytovatele rovný nule a absenci obou vedlejších účinků. |
| Kontrolní případ | Stejný člen s potřebným právem projde ke stávajícímu platebnímu toku. Schválení tím není zaručeno. |

U každého podstatného pravidla zvol metodu. Test ověří chování, inspekce kontrakt nebo návrh, demonstrace průchod rozhraním, analýza například kapacitní limit. Při psaní určujeme očekávaný důkaz. Při převzetí dodávky zaznamenáme skutečný výsledek. [NASA o požadavcích](https://www.nasa.gov/reference/appendix-c-how-to-write-a-good-requirement/) a [matici ověření](https://www.nasa.gov/reference/appendix-d-requirements-verification-matrix/) pomáhá tyto kroky propojit.

## T3 · Úplnost celé sady

Zkontroluj návaznost oběma směry. Každý dohodnutý cíl vede k pravidlu a jeho ověření. Každý požadavek má podklad a místo v rozsahu. Změny významu dohledáš přes stabilní ID, kapitolu, rozhodnutí a dotčené testy. Stačí vazby udržované na jednom místě.

Při revizi porovnej starou a novou sadu včetně odložených a zrušených pravidel. Odhaluj duplicity, rozpory, nedosažitelné stavy, chybějící podmínky, nesoulad textu s diagramem a závazky bez odpovědnosti. Výjimka musí říci, kdy má přednost. Stejnou kontrolu proveď proti navazujícím specifikacím. Kritéria pro celek shrnuje [IREB CPRE ` 3.8](https://hub.ireb.org/media/pages/resources/cpre-foundation-level-syllabus/9c084b1cfd-1787039954/cpre_foundationlevel_syllabus_en_v.3.3.0.pdf#page=29).

## T4 · Stav, čas a souběh

**Použij u formulářů, oprávnění, životních cyklů a asynchronní práce.** Popiš výchozí stav, aktéra, událost, podmínku přechodu, nový stav a vedlejší účinky. Co zůstane beze změny při chybě? Které akce jsou po přechodu zakázané?

- Pro UI rozliš načítání, prázdný výsledek, stav bez přístupu, chybu, úspěch a obnovu, pokud je lze vyvolat. Co lze vidět, spustit a napravit? Jak se chová klávesnice a fokus?
- Pro čas a souběh ověř opakování, dvojí odeslání, zastaralou verzi, odebrání práva během akce, timeout a zrušení. Uveď okamžik, ke kterému se stav posuzuje.
- Pro hranice prověř žádný, jeden a více záznamů, chybějící a prázdnou hodnotu, mez a hodnotu těsně za ní. U částek přidej měnu a zaokrouhlení, u času pásmo a inkluzivitu hranic.

## T5 · Architektura a rozhraní

**Použij, zasahuje-li změna více komponent nebo mění kontrakt.** Pro každou hranici pojmenuj volajícího, příjemce, vlastníka, odpovědnost a verzi. Uveď hlavní i zamítnutý průchod. U podstatného rozhodnutí zaznamenej důvod, zvažované možnosti a důsledky. Viz [arc42 o architektuře](https://arc42.org/overview/) a [záznamech rozhodnutí](https://docs.arc42.org/section-9/).

| Oblast | Co musí druhá strana vědět |
| --- | --- |
| Rozhraní | Operace nebo událost, povinná pole, typy, jednotky, výchozí hodnoty, rozdíl mezi chybějící hodnotou a `null` |
| Výsledek | Úspěch, známé chyby, jejich význam a možnost nápravy. Minimální příklad obou větví |
| Provoz | Doba čekání, způsob opakování, ochrana před dvojím účinkem, pořadí a doručení událostí |
| Evoluce | Kdo volání povoluje, co uvidí starší klient, kdy lze odstranit původní verzi, jak kompatibilitu ověříme |

U HTTP odkaž na konkrétní operaci v používané verzi [OpenAPI](https://spec.openapis.org/oas/v3.1.1.html#operation-object). Internímu volání nepřidávej smyšlený HTTP endpoint. [NASA o správě rozhraní](https://www.nasa.gov/reference/6-3-interface-management/) zdůrazňuje koordinaci obou stran.

## T6 · Data a migrace

**Použij při změně uloženého stavu nebo jeho významu.** Co je zdrojem pravdy? Ukaž nové a změněné entity, vztahy a násobnost. Vyznač unikátnost, povinné hodnoty, výchozí stav, platnost odkazů, hranice transakce a pravidla mazání. Uveď vlastníka dat, dobu uchování a co smí být v exportu či protokolu, pokud se mění.

Pro každý typ starého záznamu určuj cílový stav. Zkus kolizi názvu, chybějící odkaz, opakovaný běh a pád po několika úspěšných dávkách. Kdo pozná, co je převedené? Co uvidí čtenář v průběhu? Jak změnu zastavíme, obnovíme nebo bezpečně dokončíme? Jak ověříme počty i zachování významu dat? Počet řádků sám neprokazuje správnost převedených oprávnění.

## T7 · Bezpečnost a soukromí

**Použij při změně identity, důvěry, oprávnění, citlivých dat a vnějších vstupů.** Sepiš chráněná data a operace, hranici důvěry, možné škody, opatření a způsob ověření. Popiš oddělení zákazníků a rozdíl mezi povolenou akcí, viditelností a tím, co smí prozradit chyba.

- Kdo může provést akci s konkrétním objektem? Co při chybějícím či nečitelném oprávnění? Kde server kontroluje každou žádost včetně přímých volání?
- Platí stejné omezení pro seznam, detail, součty, vyhledávání, export, upozornění a záznamy, pokud existují? Co se stane po odebrání přístupu?
- Které změny potřebují audit? Zachyť aktéra, předmět, čas, výsledek a potřebné změny hodnot. Ujasni přístup k auditu a vyloučení citlivého obsahu. Používej syntetická data.

Opora pro review je v [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [modelování hrozeb OWASP](https://owasp.org/www-community/Threat_Modeling) a [NIST SSDF 1.1, PW.1 a PW.2](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf#page=20). Právní a oborové povinnosti musí mít konkrétní podklad pro daný produkt.

## T8 · Kvalita a provoz

**Použij, když záleží na výkonu, dostupnosti, obnově, přístupnosti, kompatibilitě nebo jiné kvalitě.** Vyber relevantní vlastnosti podle škody při jejich selhání. [ISO/IEC 25010](https://www.iso.org/standard/25010) poskytuje rámec pro vlastnosti kvality a [arc42 ` 10](https://docs.arc42.org/section-10/) doporučuje jejich převod do měřitelných scénářů.

Příklad formy měření pro seznam účtů. Při dohodnuté zátěži a velikosti firmy měříme p95 času od odeslání dotazu do zobrazení prvního použitelného výsledku. Zapiš prostředí, objem dat, časové okno, mez, zdroj cíle a způsob měření. Bez dohodnuté meze jde o návrh měření.

Při nasazení s reálným provozním rizikem doplň pořadí verzí, indikátor úspěchu a chyby, odpovědnost za sledování, podmínku zastavení a proveditelný návrat či opravu dat. Ověř kompatibilitu se stavem, který už nová verze stihla zapsat. Postupné nasazení použij jen tam, kde je přípustné. Viz [AWS o bezpečném návratu](https://aws.amazon.com/builders-library/ensuring-rollback-safety-during-deployments/) a [Google SRE o vyhodnocení nasazení](https://sre.google/workbook/canarying-releases/).
