import {
  createViewer,
  type GraphElement,
  type GraphStyle,
  type SpritesheetData,
  type Viewer,
} from "@infrascan/graph-renderer";
import awsStyle from "@infrascan/graph-renderer/presets/aws/style.json";
import awsIcons from "@infrascan/graph-renderer/presets/aws/icons.json";
import awsIconsImage from "@infrascan/graph-renderer/presets/aws/icons.png";

const ACCOUNT = "123456789012";
const REGION = `${ACCOUNT}-eu-west-1`;

function buildNode(
  id: string,
  type: string,
  parent?: string,
  name: string = id,
): GraphElement {
  return { group: "nodes", data: { id, type, parent, name } };
}

function buildEdge(source: string, target: string, name: string): GraphElement {
  return {
    group: "edges",
    data: { id: `${source}-${name}-${target}`, name, source, target },
  };
}

export const DEFAULT_GRAPH_CONTENT: GraphElement[] = [
  buildNode(ACCOUNT, "AWS-Account", undefined, `Account ${ACCOUNT}`),
  buildNode(REGION, "AWS-Region", ACCOUNT, "eu-west-1"),
  buildNode("api", "api-gateway", REGION, "orders-api"),
  buildNode("handler", "lambda-function", REGION, "orders-handler"),
  buildNode("table", "dynamodb-table", REGION, "orders"),
  buildNode("queue", "sqs-queue", REGION, "order-events"),
  buildNode("worker", "lambda-function", REGION, "fulfilment-worker"),
  buildNode("bucket", "s3-bucket", REGION, "invoices"),
  buildEdge("api", "handler", "invokes"),
  buildEdge("handler", "table", "writes"),
  buildEdge("handler", "queue", "sends"),
  buildEdge("queue", "worker", "triggers"),
  buildEdge("worker", "bucket", "writes"),
  buildEdge("worker", "table", "reads"),
];

export type RenderWindow = Window & {
  graph?: Viewer;
};

/**
 * Draws the graph typed into the text area, redrawing whenever its contents change to a different, valid graph.
 */
export function setupGraphEntryListener(
  textArea: HTMLTextAreaElement,
  canvas: HTMLElement,
) {
  const viewer = createViewer(canvas, {
    graph: DEFAULT_GRAPH_CONTENT,
    style: awsStyle as GraphStyle,
    spritesheets: [{ data: awsIcons as SpritesheetData, image: awsIconsImage }],
    theme: "dark",
  });
  (window as RenderWindow).graph = viewer;

  let shown = JSON.stringify(DEFAULT_GRAPH_CONTENT);
  textArea.addEventListener("input", () => {
    try {
      const parsed = JSON.parse(textArea.value.trim());
      const serialized = JSON.stringify(parsed);
      if (serialized !== shown) {
        shown = serialized;
        viewer.setGraph(parsed);
      }
    } catch (err) {
      console.error("Failed to parse input as JSON: ", (err as Error).message);
    }
  });
}
