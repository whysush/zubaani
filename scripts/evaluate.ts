// npm run evaluate: scores tests/eval/sentences.json and prints a Markdown report.
import { evaluate, markdown } from './evaluation';
console.log(markdown(evaluate()));
