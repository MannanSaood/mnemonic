// The home page groups the tracks by what a reader wants to do. Every track is in exactly one area.
export interface Area { id: string; title: string; hint: string; tracks: string[] }

export const AREAS: Area[] = [
  { id: "better-code", title: "Write better code", hint: "Code that is easy to read, test and change.", tracks: ["design-patterns", "code-craft", "testing", "git"] },
  { id: "languages", title: "Know your language", hint: "What really happens when your program runs.", tracks: ["go-internals", "python", "typescript", "rust"] },
  { id: "web", title: "Build for the web", hint: "Pages, interfaces and the APIs behind them.", tracks: ["web-platform", "react", "api-design"] },
  { id: "data-ai", title: "Work with data and AI", hint: "Store it, move it, and learn from it.", tracks: ["databases", "data-engineering", "ai-engineering", "machine-learning"] },
  { id: "systems", title: "Design bigger systems", hint: "Many parts that keep working together.", tracks: ["system-design", "distributed-systems", "software-architecture"] },
  { id: "production", title: "Run it for real users", hint: "Ship it, keep it fast, and keep it safe.", tracks: ["delivery-and-cloud", "kubernetes", "reliability", "performance", "security"] },
  { id: "machine", title: "See inside the machine", hint: "From a line of code down to the hardware.", tracks: ["operating-systems", "linux", "networking", "concurrency", "computer-architecture", "compilers"] },
  { id: "foundations", title: "Think it through", hint: "The ideas under everything else.", tracks: ["algorithms", "math-for-cs"] },
];
