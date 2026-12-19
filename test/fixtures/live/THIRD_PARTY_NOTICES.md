# Third-party notices

The recorded live runs under `test/fixtures/live/` contain excerpts of three open-source repositories: in the retained requests, the model's responses that quote them, the session files and their `content/` files. The `acceptance/` files stored with the first kutt run (`kutt/ses_4c7e4dc7-…/acceptance/`) are derived from kutt the same way, and so is the demo session's export in [`docs/demo/kutt-export/`](../../../docs/demo/kutt-export/), with its recording [`docs/demo/kutt-demo.cast`](../../../docs/demo/kutt-demo.cast). Each excerpt remains under its repository's own licence, reproduced below as it stands at the pinned commit (`LICENSE` at that commit, read on 17 December 2026). The pins are also recorded in [`docs/DEVELOPMENT_REPOSITORIES.md`](../../../docs/DEVELOPMENT_REPOSITORIES.md).

If a pin changes, read that commit's licence again and update this file and [`NOTICE`](NOTICE) in the same commit.

| Repository | Pinned commit | Licence | Where its excerpts are |
|---|---|---|---|
| [unjs/ofetch](https://github.com/unjs/ofetch) | `1dbc37fd1ceab832fc7c90cad81b1091c95ba563` | MIT | `ofetch/` |
| [thedevs-network/kutt](https://github.com/thedevs-network/kutt) | `279b491b53bbd01fbae70f603222526962772061` | MIT | `kutt/`; `docs/demo/kutt-export/` and `docs/demo/kutt-demo.cast` |
| [anthropics/claude-code-action](https://github.com/anthropics/claude-code-action) | `1d6de8cb0c237e7c15e9e1bdf973826ebae490cc` | MIT | `claude-code-action/` |

The excerpts are used unmodified, apart from the line numbers and frame the product adds when it sends a file to the model. They hold the repositories' own contact details where those appear in their source, such as the e-mail addresses in kutt's files.

## ofetch

https://github.com/unjs/ofetch, commit `1dbc37fd1ceab832fc7c90cad81b1091c95ba563`, file `LICENSE`:

```text
MIT License

Copyright (c) Pooya Parsa <pooya@pi0.io>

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
```

## kutt

https://github.com/thedevs-network/kutt, commit `279b491b53bbd01fbae70f603222526962772061`, file `LICENSE`:

```text
MIT License

Copyright (c) 2020 Kutt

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
```

## claude-code-action

https://github.com/anthropics/claude-code-action, commit `1d6de8cb0c237e7c15e9e1bdf973826ebae490cc`, file `LICENSE`:

```text
MIT License

Copyright (c) 2025 Anthropic, PBC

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
```
