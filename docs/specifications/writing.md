# Jak napsat specifikaci pro tým, který zná produkt

[Znalostní báze](README.md) · [Šablony](templates.md) · [Review](review.md)

## P1 · Začni změnou, kterou tým potřebuje posoudit

Nejdřív si ujasni, jaká rozhodnutí má dokument umožnit. Produkt potřebuje vymezit dopad, design odlišit stavy, vývoj znát pravidla a QA předpovědět výsledek. Každý musí umět začít přímo ve své kapitole.

- Zjisti, co už čtenáři znají. Vysvětli nový význam známého pojmu, hranici mezi podobnými akcemi nebo změnu výchozího nastavení.
- Projdi poslední schválenou verzi, otevřené připomínky, platné kontrakty a případně chování produktu. U každého zdroje rozliš, zda popisuje současnost, nebo dohodnutou budoucnost.
- Napiš první odstavec jako omezení → dopad → změna. Připoj nejbližší věc, kterou si čtenář může omylem zahrnout do rozsahu.

**Příklad úvodu.** Každá role dnes umožňuje platit ze všech účtů. Vlastník potřebuje delegovat platby z provozního účtu a současně zabránit platbám ze mzdového účtu. Nově určí rozsah účtů pro každé přiřazení role. Pravidla pro schvalování plateb zůstávají v Approvals.

Východiska pro práci se znalostmi publika a vymezení rozsahu poskytují [Google Technical Writing o publiku](https://developers.google.com/tech-writing/one/audience) a [o struktuře dokumentu](https://developers.google.com/tech-writing/one/documents).

## P2 · Zvol osnovu podle otázek čtenáře

Piš jednu stručnou stránku. Jediné menu tvoří názvy úkolů a otázek čtenáře. Rozhodnutí zapracuj přímo k příslušné situaci. Na konci ponech jen otevřené otázky. U každé důležité akce vysvětli, kdo kontroluje přístup, co se uloží a jak se řeší chyba. Při změně dat ukaž ER diagram, migraci a dopad na stávající záznamy. Volání mezi službami znázorni sekvenčním diagramem. Odliš ověřený stav od návrhu. Kontrolní seznamy ponech mimo stránku. [Ukázka](example.md) ukazuje rozsah.

Každý nadpis zkus přečíst samostatně v navigaci. „Giving someone access“ odliší přidělení role od úpravy oprávnění v celé roli. „Details“ může znamenat obojí. Pokud kapitola přesahuje několik různých rozhodnutí, rozděl ji v místě, kde se mění čtenářova otázka.

**Uvnitř kapitoly** napiš nejprve závěr, pak podmínky, důsledky a výjimky. Příklad přidej, pokud odliší dvě rozumné interpretace. Příběh postavy má smysl u průchodu, kde každý krok závisí na předchozím stavu. Čtenář pravidla o migraci nemá hledat jméno účastníka úvodního příkladu.

[Experimenty s vyhledáváním informací v textu](https://bpspsychub.onlinelibrary.wiley.com/doi/abs/10.1111/j.2044-8279.1983.tb02551.x) podporují používání nadpisů. Přesná osnova musí odpovídat produktu. [Google nabízí pravidla pro popisné nadpisy](https://developers.google.com/style/headings).

## P3 · Jedna podmínka musí vést k předvídatelnému výsledku

U pravidla zkontroluj **kdo, při jaké události, za jaké podmínky, nad čím a s jakým výsledkem**. Doplň okamžik účinnosti, pokud se může lišit od okamžiku změny. U negativní větve uveď i zakázané vedlejší účinky.

| Slabá formulace | Přesnější formulace | Co lze ověřit |
| --- | --- | --- |
| Změny oprávnění se projeví okamžitě. | Po odebrání posledního oprávnění server zamítne příští požadavek i v otevřené relaci. | Opakování dříve povolené akce |
| Přístup je omezen podle rolí. | Jediné přiřazení musí současně zahrnout akci i účet. | Platba z účtu B při právu platit pouze z A |
| Platba se vhodně ošetří. | Při zamítnutí se nevolá poskytovatel ani schvalování a platba se neprovede. | Výsledek a absence vedlejších účinků |
| Obrazovka se načte rychle. | Uveď měřený úsek, datový objem, zátěž, percentil, horizont a schválený limit. | Chybějící limit vyžaduje rozhodnutí |

První tři příklady vycházejí z Permissioning. Poslední ukazuje chybějící podklad. Nevymýšlej číslo kvůli dojmu přesnosti.

Rozděl dva nezávisle selhávající závazky. Společnou podmínku klidně napiš jednou nad tabulkou. U každého výsledku musí být samostatně poznat, zda platí. Podrobnější kontrolu nabízí [NASA, Appendix C](https://www.nasa.gov/reference/appendix-c-how-to-write-a-good-requirement/).

## P4 · Udržuj přesný slovník a stav tvrzení

- Použij stejné názvy jako produkt. Pokud „role“ určuje akce a „přiřazení“ určuje účty, nezaměňuj je ani v popisku obrázku. Technický identifikátor doplň vedle názvu při prvním použití, pokud pomůže dohledání.
- Připisuj akce tomu, kdo je provádí. „Server zamítne uložení“ vyjadřuje jiný závazek než „Editor skryje tlačítko“. [Doporučení k činnému rodu](https://developers.google.com/style/voice) pomáhají odstranit nejasného aktéra.
- Rozliš **dnes**, **dohodnuto**, **navrženo**, **předpoklad** a **otevřeno**. Označení stačí v úvodu souvislého bloku. U předpokladu uveď způsob ověření a následek, pokud neplatí.
- Závazné chování vyjádři přímo. „Může“ používej pro možnost či oprávnění, „musí“ pro povinnost. Formální klíčová slova MUST a SHOULD mají zvláštní význam jen při vědomém přijetí příslušné konvence. Viz [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174.html).
- Vyškrtni slova „správně“, „snadno“, „podle potřeby“ a „atd.“, pokud nahrazují chybějící kritérium. Zachovej přesný odborný termín, když patří do běžného slovníku týmu.

## P5 · Pravidlo má jedno hlavní místo

Rozsah budoucích účtů vysvětli u výběru účtů. V části o migraci popiš jen přiřazený rozsah a odkaž na jeho definici. Test přidává konkrétní vstup a výsledek. Rozhodnutí přidává důvod a odmítnutou alternativu.

V jedné kapitole ukaž nejdřív otevřené otázky s důsledky a dočasným chováním. Potom seskup potvrzené volby podle témat. U obou částí ponech viditelné nadpisy a odkazy, aby čtenář nemusel zapínat poznámky. Když se otázka uzavře, zachovej odkaz z jejího ID na rozhodnutí. Změnu promítni do pravidla, příkladů i ověření. Starší rozhodnutí nepřepisuj bez záznamu nástupce.

Při přepisu si mimo hlavní text sestav mapu **zdroj → pravidlo → místo ve specifikaci → ověření**. Stabilní identifikátor ponech i po přesunu kapitoly. Porovnej nevyužité zdroje a nově vzniklá tvrzení. Původní výjimku můžeš vědomě vyřadit pouze s doloženým rozhodnutím.

Pokud dva podklady dávají rozdílný výsledek, popiš nejmenší vstup, na kterém se liší. Uveď, co čeká na rozhodnutí a co platí mezitím. Chybějícího vlastníka či dočasné pravidlo označ jako neurčené. [Ukázka s kolizí rolí](permissioning-review.md).

## P6 · Odliš požadavek, návrh a důkaz

Požadavek popisuje chování, které musí zůstat pravdivé při změně implementace. Technický návrh vysvětluje, jak ho tým zajistí. Pokud je konkrétní technologie nebo rozhraní závazné, připiš zdroj omezení a důvod.

| Vrstva | Příklad |
| --- | --- |
| Potřeba | Odebrané oprávnění nesmí dál fungovat v otevřené relaci. |
| Požadavek R19 | Příští požadavek po změně role posoudí server podle nových práv. |
| Návrh | Služba načte aktuální přiřazení jedním dotazem bez mezipaměti mezi požadavky. |
| Ověření | Stejná relace a stejný účet. Před změnou je akce povolena, po odebrání posledního grantu zamítnuta. |

Ověření doplň o kontrolu dopadu. Člověk, který stejné oprávnění stále získává jinou rolí na daném účtu, o ně nesmí omylem přijít. [Technická pravidla](technical.md) rozvádějí hraniční případy.
