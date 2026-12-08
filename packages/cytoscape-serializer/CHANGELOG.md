# @infrascan/cytoscape-serializer

## 0.3.5

### Patch Changes

- [#223](https://github.com/infrascan/infrascan/pull/223) [`02ec3e4de99e21a517abf910aef25db28d0355ba`](https://github.com/infrascan/infrascan/commit/02ec3e4de99e21a517abf910aef25db28d0355ba) Thanks [@lfarrel6](https://github.com/lfarrel6)! - The cytoscape serializer now drops edges whose source or target is not a node in its output (such as edges to informational nodes), so the graph it produces always loads in Cytoscape. `render` no longer filters edges itself.

## 0.3.4

### Patch Changes

- [#123](https://github.com/infrascan/infrascan/pull/123) [`d05dc6ffe36f6b219964407b63b002520cf89795`](https://github.com/infrascan/infrascan/commit/d05dc6ffe36f6b219964407b63b002520cf89795) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Introduce informational node support

## 0.3.3

### Patch Changes

- [#121](https://github.com/infrascan/infrascan/pull/121) [`746a5920c5db6f58a9f40def54c8c75797018ac4`](https://github.com/infrascan/infrascan/commit/746a5920c5db6f58a9f40def54c8c75797018ac4) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Update cytoscape serializer interface to expose more of the structured node data

## 0.3.2

### Patch Changes

- [#99](https://github.com/infrascan/infrascan/pull/99) [`e71d0146f802fd0eb93ada12972ae1d905ee809d`](https://github.com/infrascan/infrascan/commit/e71d0146f802fd0eb93ada12972ae1d905ee809d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add type to node data

## 0.3.1

### Patch Changes

- [`8ae006041db7a0c71f459cb9c4b520e05e130f9d`](https://github.com/infrascan/infrascan/commit/8ae006041db7a0c71f459cb9c4b520e05e130f9d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add default parent for nodes

## 0.3.0

### Minor Changes

- [#89](https://github.com/infrascan/infrascan/pull/89) [`913867b73a72791c79a69ebfec8bf94331654c1d`](https://github.com/infrascan/infrascan/commit/913867b73a72791c79a69ebfec8bf94331654c1d) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Migrate graph output to a standard schema for easier search/filter

## 0.2.1

### Patch Changes

- [#84](https://github.com/infrascan/infrascan/pull/84) [`437026c`](https://github.com/infrascan/infrascan/commit/437026cc278ec4b380bcaf3a7a675f3762ce3bea) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Bump aws client sdk versions to remove vulnerable dependency

## 0.2.0

### Minor Changes

- [#77](https://github.com/infrascan/infrascan/pull/77) [`21d4ecf`](https://github.com/infrascan/infrascan/commit/21d4ecf4b7fec31f4ac7b2cc5857aa5d2b725075) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add graph serializer function to convert @infrascan/shared-types graph model into a cytoscape graph

## 0.1.0

### Minor Changes

- [#75](https://github.com/infrascan/infrascan/pull/75) [`4634235`](https://github.com/infrascan/infrascan/commit/4634235d61bd6bd817c6fb9e62add778218b69b6) Thanks [@lfarrel6](https://github.com/lfarrel6)! - Add graph serializer library to integrate with cytoscape.
