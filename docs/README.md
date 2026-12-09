# Shader Blueprints — documentation

![Shader Blueprints: the graph editor, the node settings and the live preview](images/overview-dark.png)

Shader Blueprints is a node-based GLSL editor that runs in the browser: you wire blocks into a graph, the graph is compiled
into a WebGL2 shader on every change, and the preview on the right shows the result. Finished shaders go out as GLSL,
a three.js material or a Unity shader.

| Page | What is in it |
|---|---|
| [Getting started](getting-started.md) | Installing, running, a tour of the window, your first shader in five blocks. |
| [Working in the editor](editor.md) | Adding and wiring blocks, values on inputs, settings, the code tab, problems, the preview, textures, projects, import / export, themes, languages, shortcuts. |
| [Node reference](nodes.md) | Every block: pins, defaults, settings and options (generated from the code). |
| [Examples](examples.md) | The sixteen example graphs, what each one shows and what to try in it. |
| [Exporting](export.md) | Copy GLSL, the three.js module, the Unity shader, the project file format. |
| [How it works](architecture.md) | The graph → GLSL compiler, stages and varyings, the preview, storage, translations, themes; adding a node or a language. |
| [Development](development.md) | Scripts, the test layers, golden files, regenerating the screenshots and the node reference. |

![The example graphs, rendered by the app](images/gallery.png)
