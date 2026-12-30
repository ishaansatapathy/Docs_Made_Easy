# The symbols of the board

One small SVG file for every symbol. `node pipeline/symbols.mjs` makes them all again, together with `engine/symbols.json`, which knows their names. Do not change the files here by hand.

The drawings are the original ones. We only made the files smaller, and gave logos that are black or very dark a light version, because our board is dark.

## Where they come from

| Symbols | Source | What the owner allows |
| --- | --- | --- |
| AWS services (`aws-…`) | [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/), package of 31 July 2026 | "We allow customers and partners to use these toolkits and assets to create architecture diagrams." |
| Google Cloud products (`gcp-…`) | [Google Cloud icons](https://cloud.google.com/icons) | Made for "diagrams, technical documentation, and more" |
| Kubernetes objects (`k8s-…`) | [Kubernetes icons](https://github.com/kubernetes/community/tree/main/icons) | Apache-2.0 or CC BY 4.0. The Kubernetes logo is a trademark of The Linux Foundation |
| Oracle Cloud services (`oci-…`) | [OCI architecture toolkit](https://docs.oracle.com/en-us/iaas/Content/General/Reference/graphicsfordiagrams.htm) | "Use these assets to draw custom architecture diagrams for your OCI implementation." |
| Network devices (`net-…`) | [Affinity](https://github.com/ecceman/affinity) by ecceman | Unlicense, free for everything |
| Logos of tools and companies | [SVG Logos](https://github.com/gilbarbara/logos) by Gil Barbara | CC0 1.0 |
| | [Simple Icons](https://github.com/simple-icons/simple-icons) | CC0 1.0 |
| | [Devicon](https://github.com/devicons/devicon) | MIT, see below |
| | [theSVG](https://github.com/glincker/thesvg) | MIT, see below |
| | [Skill Icons](https://github.com/tandpfun/skill-icons) | MIT, see below |
| Line icons (in `engine/symbols.json`) | [Lucide](https://github.com/lucide-icons/lucide) | ISC, see below |

A free file does not make a logo free. Every logo stays the trademark of its owner. We show it only to name the tool that a lesson speaks about, never as if its owner had made or approved the lesson. Whoever wants to change a logo or use it for advertising has to ask its owner.

Azure services are not here yet: Microsoft wants everybody who downloads them to accept its terms first.

## Notices

### MIT License: Devicon, theSVG, Skill Icons, and the parts of Lucide that come from Feather

Copyright (c) 2015 konpa (Devicon)
Copyright (c) 2025 thesvg.org (theSVG)
Copyright (c) 2022 tandpfun (Skill Icons)
Copyright (c) 2013-present Cole Bemis (Feather)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### ISC License: Lucide

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
