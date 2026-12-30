// Which symbol stands on a thing? The real logo, the lines of an icon, or nothing. A wrong logo is worse than none.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { examples, stack } from '../engine/diagram';
import { isSymbol, symbols, tool, type Symbols } from '../engine/symbols';
import { untag } from '../engine/talk';
import type { Pic } from '../lib/class/types';

const name = (p?: Pic): string => (!p ? '-' : 'logo' in p ? p.logo : 'line');
const docs = (page: string, title: string, text = ''): Symbols => symbols({ page, docs: title, text });
const express = docs('https://expressjs.com/en/starter/hello-world.html', 'Express.js', 'The app starts a server. You can use Node.js for this.');
const same = (s: Symbols, list: Record<string, string>): void => assert.deepEqual(Object.fromEntries(Object.keys(list).map((k) => [k, name(s.of(k))])), list);

test('a name that can only mean one thing gets its logo', () => {
  same(express, {
    JavaScript: 'javascript', 'JS app': 'javascript', 'app.js': 'javascript', 'node app.js': 'nodejs', 'Node.js server': 'nodejs', 'package.json': 'npm', 'npm install express': 'npm', TypeScript: 'typescript',
    'Docker container': 'docker', 'docker-compose.yml': 'docker', PostgreSQL: 'postgresql', 'your MongoDB': 'mongodb', 'C++ code': 'cpp', 'Express app': 'express', 'React component': 'react', GitHub: 'github',
    'AWS Lambda': 'aws-lambda', 'Amazon S3': 'aws-simple-storage-service', 'AWS S3 bucket': 'aws-simple-storage-service', DynamoDB: 'aws-dynamodb', 'Amazon EC2': 'aws-ec2', AWS: 'aws', 'aws s3 ls': 'aws', 'Go program': 'go', 'Node server': 'nodejs',
  });
});
test('an ordinary word needs a proof from the docs', () => {
  same(express, { go: '-', 'go to the next': '-', lambda: '-', rust: 'rust', chai: 'line', 'express yourself': '-', router: '-', 'code base': '-', 'no JavaScript': '-', 'React or Vue': '-', 'Hello world': '-', app: '-' });
  same(docs('https://go.dev/doc/tutorial', 'Go'), { Go: 'go', 'Go program': 'go', 'go run main.go': 'go', 'main.go': 'go' });
  same(docs('https://docs.aws.amazon.com/lambda/latest/dg/welcome.html', 'AWS Lambda'), { Lambda: 'aws-lambda', 'Lambda function': 'aws-lambda', 'S3 bucket': 'aws-simple-storage-service', 'IAM role': 'aws-role' });
  same(docs('https://kubernetes.io/docs/concepts/', 'Kubernetes'), { pod: 'k8s-pod', Kubernetes: 'kubernetes' });
  same(docs('https://www.chaijs.com/guide/', 'Chai'), { chai: 'chai' });
  // A node of a graph is not Node.js.
  same(docs('https://neo4j.com/docs/', 'Neo4j', 'Every node has relationships. The driver runs on Node.js.'), { node: '-', 'node Person': 'line', Neo4j: 'neo4j' });
  same(docs('https://nodejs.org/api/', 'Node.js'), { node: 'nodejs' });
});
test('a file without a web address belongs to no cloud', () => {
  same(docs('', 'My notes', 'The user opens the page.'), { user: 'line', database: 'line', instance: '-', JavaScript: 'javascript' });
});
test('a tool that somebody types alone is always the tool', () => {
  const list = { Go: 'go', go: 'go', express: 'express', node: 'nodejs', next: 'nextjs', 'C#': 'csharp', Lambda: 'aws-lambda', 'API Gateway': 'aws-api-gateway', S3: 'aws-simple-storage-service', dynamo: 'aws-dynamodb', 'Pod 2': 'k8s-pod', user: 'line', database: 'line', 'Foo Bar': '-' };
  assert.deepEqual(Object.fromEntries(Object.keys(list).map((k) => [k, name(tool(k))])), list);
  const { lesson, missing } = stack(['React', 'Foo Bar', 'C#', '#docker', '<b>']);
  assert.deepEqual(missing, ['Foo Bar', '<b>']);
  assert.deepEqual(lesson.steps[0]!.draw.flatMap((d) => ('text' in d && !('arrow' in d) ? [d.text] : [])), ['React', 'Foo Bar', 'C#', 'docker', '<b>']);
  // Every thing in our own examples has its symbol.
  for (const e of examples()) for (const d of e.lesson.steps[0]!.draw) assert.ok(!('box' in d), `${e.name}: ${JSON.stringify(d)}`);
});
test('everything else gets the lines of an icon, if there is a plain one', () => {
  same(express, { browser: 'line', user: 'line', 'your server': 'line', 'the database': 'line', 'access token': 'line', 'localhost:3000': 'line', counter: '-', constructor: '-', 'hash map': '-', 'first letter': '-', photo: 'line' });
  same(docs('https://docs.docker.com/get-started/', 'Docker', 'Build a Docker image.'), { 'base image': '-', 'your container': 'line', Docker: 'docker' });
  assert.equal(name(express.lang('js')), 'javascript');
  assert.equal(name(express.lang('sh')), 'line');
  assert.equal(name(express.lang('text')), '-');
});
test('the writer can name a symbol, and the real logo of a box comes first', () => {
  assert.equal(name(express.of('my cloud', 'aws-lambda')), 'aws-lambda');
  assert.equal(name(express.of('storage', 'docker')), 'docker');
  assert.equal(name(express.of('JavaScript', 'spark')), 'javascript');
  assert.equal(name(express.of('counter', 'user')), 'line');
  assert.deepEqual(untag('App #yellow #user'), { text: 'App', color: 'yellow', icon: 'user' });
  // No symbol at all, so it is a text.
  assert.deepEqual(untag('jump to #top'), { text: 'jump to #top' });
  assert.ok(isSymbol('user') && isSymbol('aws-lambda') && !isSymbol('404') && !isSymbol('my-element') && !isSymbol('constructor'));
});
// The logos are not in the repo. Whoever has not made them yet has nothing to check.
test('every logo has its file', { skip: !existsSync('public/symbols/docker.svg') && 'run: node pipeline/symbols.mjs' }, () => {
  const { logos } = JSON.parse(readFileSync('engine/symbols.json', 'utf8')) as { logos: object };
  assert.ok(Object.keys(logos).length > 3000);
  assert.deepEqual(Object.keys(logos).filter((l) => !existsSync(`public/symbols/${l}.svg`)), []);
});
