// The side sheet's stylesheet switches to dark mode on [dark] (YouTube's own
// attribute). Mirror the system setting before first paint.
if (matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.setAttribute("dark", "");
