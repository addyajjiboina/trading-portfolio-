# Trading bots

Source of my project site: paper-trading bots that are backtested before they trade and publish live results.

Live at https://addyajjiboina.github.io/trading-portfolio-/

## How it works

Plain HTML, CSS and JavaScript, served by GitHub Pages. There is no build step.

Each bot's own repo commits three files after every run: `history.json`, `positions.json` and `trades.json`. The site reads them straight from GitHub (`raw.githubusercontent.com`), so the pages stay current without redeploying.

- `projects.json`: the list of bots on the home page, and where each one's data lives
- `assets/bot.js`: loads a bot's data and draws its page
- `assets/site.css`: styles
- `survival-bot/`: the Survival Bot page

## Adding a bot

1. Make the bot's repo publish `history.json`, `positions.json` and `trades.json` in the same format (see `paper/export_dashboard.py` in [survival-trading-bot](https://github.com/addyajjiboina/survival-trading-bot)).
2. Add an entry to `projects.json` with its `id`, `name`, `summary`, `page`, `data` folder URL and `launched` date.
3. Copy `survival-bot/` to a new folder, rewrite the text, and change the id in `renderBot("...")`.
