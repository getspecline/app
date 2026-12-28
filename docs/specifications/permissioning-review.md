# Review Permissioning podle znalostní báze

[Znalostní báze](README.md) · [Interaktivní demo](../../design/spec-goal/reader.html) · [Posuzovaný text](../../design/spec-goal/reader.md) · [Původní požadavky a rozhodnutí](../../design/spec-goal/permissioning.md)

**Závěr pro posuzovaný výřez.** Základní model přístupu lze použít k produktovému review. U migrace a přijetí neúplné pozvánky chybí rozhodnutí, podle kterých by šlo jednoznačně převzít implementaci. V kontrole oprávnění zůstává jedna známá nejasnost.

Podkladem je lokální přepis vycházející z revize 3 a místní podklad s R a D. Jde o kontrolu dokumentace. Neběžel test bankovní aplikace ani rozhovory se čtenáři. Otázky níže jsou podněty k rozhodnutí. Nemění stav zdrojové specifikace.

## Co zachovat

- Oddíl 02 ukazuje, že dvě přiřazení nelze zkombinovat do nového práva. Stačí k tomu dvě varianty ve společné tabulce.
- Oddíl 04 ukazuje účinek obou rozsahů na nově otevřený účet. Čtenář nemusí pro tuto odpověď otevřít katalog oprávnění.
- Oddíl 09 rozlišuje navrženou budoucnost a dočasné chování. U Q3 je jasné, že současný způsob provedení platby zůstává za kontrolou přístupu.

## A · Blokuje převzetí migrace při shodě názvu

**Důkaz.** [03, Starter roles](../../design/spec-goal/reader.md#starter-roles) i R29 počítají se třemi počátečními rolemi u každé firmy. [08, Existing customers](../../design/spec-goal/reader.md#08-existing-customers) přeskakuje obsazená jména a existující vlastní role začínají bez oprávnění. Kontroly T3 a T6.

**Protipříklad.** Firma už má vlastní roli `Bookkeeper`. Po přeskočení jména může mít roli správného názvu bez jediné výchozí pravomoci. Kontrola pouhé existence názvu by prošla.

**K uzavření.** Produkt musí určit, co má vlastník vidět a jaké mají být výsledné granty. Podle toho sjednotit R29 s kapitolami 03 a 08. Otestovat firmu s kolizí i bez ní. Porovnat ID, názvy, oprávnění a vazby na členy.

## B · Blokuje přijetí částečně neplatné pozvánky

**Důkaz.** [04, Giving someone access](../../design/spec-goal/reader.md#04-giving-someone-access) vyžaduje neprázdný výběr. Při přijetí se zahazují neplatné položky. R21 požaduje převzetí přiřazení z pozvánky. Jednotka odstraňování není vymezená. Kontroly P3, T4 a T7.

**Protipříklad.** Jediné přiřazení v pozvánce zahrnuje účty A a B. Před přijetím B přestane existovat. Odstranění jedné vazby ponechá přístup k A. Odstranění celého přiřazení vyvolá konflikt a vyžádá novou pozvánku. Uzavřený, ale stále existující účet je jiný případ podle oddílu 07.

**K uzavření.** Potvrdit, který výsledek má nastat. Upřesnit R21 i pravidlo přijetí. Ověřit zánik jediného, jednoho ze dvou a všech vybraných účtů. Prověřit, že přijetí nikdy nerozšíří původní rozsah.

## C · Blokuje provozní postup při zastavení migrace

**Důkaz.** [Oddíl 08](../../design/spec-goal/reader.md#08-existing-customers) uvádí transakci na firmu, společný přechod a zastavení při dalším Adminovi. [Q4](../../design/spec-goal/reader.md#q4--which-roles-should-additional-admins-receive) výslovně odkládá volbu náhradní role. Chybí stav již převedených firem při pozdním zjištění překážky. Kontroly T6 a T8.

**Protipříklad.** Firmy A a B jsou zapsané, C má dva Adminy. Má být tato situace vyloučena kontrolou před prvním zápisem, nebo má postup popsat bezpečné zastavení a pokračování?

**K uzavření.** Technický vlastník s produktem stanoví hranici kontroly, stav všech tří firem po chybě a podmínku opakovaného spuštění. Test zahrne chybu i druhý běh bez zdvojených rolí. Rozhodnutí Q4 se tím nepředjímá.

## D · Známá závislost kontroly neznámého klíče

**Důkaz.** [Security](../../design/spec-goal/reader.md#security) výslovně upozorňuje, že R8 odmítá neznámé klíče a starší postup mohl pustit Admina dál ještě před ověřením klíče. R9 řeší nový, již registrovaný klíč. Kontroly P5 a T7.

**Po úpravě.** [Přehled otázek](../../design/spec-goal/reader.md#other-follow-ups) odkazuje na technickou nejasnost. Zbývá určit odpovědnost, odděleně ověřit neexistující klíč u Admina i běžného člena a nově registrovaný klíč u Admina a potvrdit pořadí kontrol vůči R8 a R9. Původní čtyři produktové otázky zůstávají samostatné.

## E · Doporučení k orientaci v tabulce

V [oddílu 02](../../design/spec-goal/reader.md#02-how-it-works) je až pod tabulkou výslovně uvedeno, že obě role má stejný člen. Zkus před tabulku přesunout krátké uvedení „One member holds both assignments.“ Ověř, zda čtenář správně vysvětlí oba řádky už při prvním pohledu. Kontroly P2 a V3.

## Ověření s týmem

Moderátor zadá jen první sloupec. Neprozradí kapitolu ani správný výsledek. Po odpovědi se zeptá, podle čeho se čtenář rozhodl.

| Úloha | Očekávaný výsledek a místo |
| --- | --- |
| Člen smí platit z A a pouze číst B. Může zaplatit z B? | Ne. Žádné přiřazení nepovoluje platbu z B. Oddíl 02. |
| Firma otevře další účet. Které přiřazení ho zahrne samo? | Pouze rozsah všech současných a budoucích účtů. Oddíl 04. |
| Co se zobrazí po otevření odkazu na skrytý účet? | Stejný výsledek jako u chybějícího účtu. Oddíl 05. |
| Vlastník odebere poslední právo platit před odesláním otevřeného formuláře. Projde platba? | Ne. Platí nová práva při dalším požadavku. Oddíl 07. |
| Firma má dalšího Admina. Jakou dostane roli? | Dosud neurčeno. Migrace se zastaví. Oddíly 08 a 09. |

Zapiš výsledky podle [postupu review](review.md). Pro ověření přenositelnosti pak použij jinou funkci, například změnu úložiště obrázků, kde hlavní riziko leží v dostupnosti starých souborů.
