## Website speed (vitalsfix)

When asked to make the site faster, improve Lighthouse / PageSpeed, or fix Core Web Vitals:

1. Build for production and serve it, then measure: `npx vitalsfix audit <url> --runs 3 --out .vitalsfix/before.json`
2. Take the biggest problem, read its fix: `npx vitalsfix recipe <name>` (run from the project folder, it shows the
   fixes for the detected framework), and make one small change. For a slow LCP, start with the recipe the audit names
   under "LCP time goes to"; if it says the LCP element is not in the HTML the server sends, start with
   `npx vitalsfix recipe client-rendering`.
3. Rebuild and measure into `.vitalsfix/after.json`, then `npx vitalsfix compare .vitalsfix/before.json .vitalsfix/after.json`.
   Undo the change if it reports slower; otherwise keep it, copy after.json to before.json, and repeat.
4. Stop at 90+ or when what's left needs the user's decision. Report before and after numbers and every kept change.

Never change how the page looks or works, and never claim a speed-up you didn't measure.
