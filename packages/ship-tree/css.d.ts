// Side-effect stylesheet imports (`import "…/styles.css"`), which TypeScript 6
// checks by default (`noUncheckedSideEffectImports`). The consuming bundler
// handles the CSS; this only tells the type checker the module exists.
declare module "*.css";
