# Proklikávatelná specifikace

[Znalostní báze](README.md) · [Permissioning](../../design/spec-goal/reader.html) · [Podporovaný formát Specline](specline.md)

## Lokální náhled nové funkce

Vytvoř čtenářský Markdown podle [osnovy](templates.md). Zachovej jazyk specifikace. Použij jedno `#` pro název, jednu větu o výsledku a `##` pro jednotlivá témata. Náhled je očísluje v jediné nabídce stejně jako ve Znalostní bázi. Podnadpisy `###` zůstanou v textu.

Generátor je součástí [autorského skillu](../../skills/specline-write-spec/scripts/render.cjs). Příkaz spusť ze složky `specline-write-spec` nebo použij absolutní cestu ke skriptu. Pro výstup zvol vyhrazený soubor, který se při další generaci přepíše.

```sh
node scripts/render.cjs cesta/feature.md cesta/feature.html
```

Vygenerované HTML obsahuje navigaci, styly, přiložené obrázky a případně knihovnu Mermaid. Při sdílení s ním odcházejí i celé původní snímky včetně částí mimo výřez. Používej schválené podklady bez citlivých údajů. Pro práci s vlastními návrhy kontroluj vstupní soubory a použij samostatnou složku pro každou specifikaci.

## Obrazovky

Obrázky PNG vlož na samostatné řádky v jediném odstavci. Cesty musí mířit do složky dokumentu nebo jejích podsložek. Každý obrázek dostane viditelný přepínač podle názvu v uvozovkách. Text v hranatých závorkách popisuje změnu v daném stavu a slouží i jako alternativa obrázku.

```markdown
![U role je vidět výběr účtů.](screens/member.png "Člen")
![Pozvánka čeká na přijetí.](screens/invite.png "Pozvánka")
```

Pokud je nejdůležitější prvek v dlouhém formuláři malý, ulož vedle `feature.md` soubor `feature.screens.json`. Každé pole má hodnoty x, y, šířka a výška v pixelech původního souboru. Vynechaný obrázek se zobrazí celý. Kliknutí otevře originál s přepínáním šipkami a volbou 1:1.

```json
{
  "screens/member.png": [120, 200, 540, 360]
}
```

## Otázky, rozhodnutí a technické diagramy

Rozhodnutí popiš u příslušného pravidla. Pouze nevyřešené otázky patří na konec do tabulky podle [ukázky](example.md).

Diagramy zapiš do bloků `mermaid`. Pro změnu schématu ukaž sloupce a vazby v `erDiagram` a zviditelni rozdíl proti současnému stavu. Pro vyhodnocování podmínek ukaž v `flowchart TD` kladné i záporné větve. Po otevření zkontroluj, že se diagram vykreslil, popisky jsou čitelné a text vystihuje stejné důsledky.

Tento náhled používá obecné diagramy Mermaid. Ručně připravené přepínání databázového modelu, procházení konkrétních platebních scénářů a redakční poznámky patří k demu Permissioning. To se nadále sestavuje vlastním příkazem `node design/spec-goal/build-reader.cjs`. Pro uložení stránky použij [postup ve Specline](specline.md).
