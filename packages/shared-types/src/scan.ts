import type { AwsContext, Connector } from "./api";
import type { Serialized } from "./serialized";

export interface CommandCallMetadata {
  account: string;
  region: string;
  partition?: string;
  timestamp: number;
}

export interface State<O, I = unknown> {
  _metadata: CommandCallMetadata;
  _result: O;
  _parameters?: I;
}

export type GenericState = State<unknown>;

/**
 * What one account scan covered: returned by the SDK's performScan, and stored
 * alongside a graph so readers can tell its scope without loading it.
 */
export interface ScanMetadata {
  /**
   * The account ID scanned
   */
  account: string;
  /**
   * The regions scanned
   */
  regions: string[];
  /**
   * The region considered as default for the scan. Used to scrape state for global services.
   */
  defaultRegion: string;
}

/**
 * Metadata for any piece of state generated — when it was scanned, and what version of the state schema it uses
 */
export interface StateMetadata {
  version: string;
  /**
   * Epoch value (in ms)
   */
  timestamp: number;
}

/**
 * Coordinates of a node in the graph including an optional position on the Z axis
 */
export interface Coordinates {
  x: number;
  y: number;
  z?: number;
}

/**
 * Indicates how the node should be consumed.
 *
 * - Informational nodes are not likely to be useful when rendered, but may include useful insights for infrastructure comprehension. Informational nodes are unlikely to have edges.
 * - Visual nodes should be considered a superset of informational nodes - they convey information and can be rendered in an obvious way.
 */
export type NodeClass = "informational" | "visual";

/**
 * Details about the nodes position in the graph and how it relates to other components
 */
export interface GraphInfo {
  /**
   * The unique ID of the node in the graph
   * @deprecated Use Resource.id instead
   */
  id: string;
  /**
   * The human readable name of the node in the graph
   * @deprecated Use Resource.name instead
   */
  label: string;
  /**
   * The type of the node, used for assigning an icon in the graph
   */
  nodeType: string;
  /**
   * Indicates if the node is intended to be rendered or used for infrastructure comprehension.
   */
  nodeClass: NodeClass;
  /**
   * The ID of the parent node, optional.
   */
  parent?: string;
  /**
   * The coordinates of the node in the graph, optional.
   */
  coords?: Coordinates;
}

/**
 * The tenant that the resource has been created in, typically an account or org. Should be defined for every resource.
 */
export interface Tenant {
  /**
   * CSP that the state refers to (aws, gcp, azure)
   */
  provider: string;
  /**
   * The partition of this state e.g. govcloud, cn partitions
   */
  partition?: string;
  /**
   * The unique ID for the tenant (e.g. account id)
   */
  tenantId: string;
}

/**
 * The geo data for a resource tracking where it is deployed to and, if known, which specific zones (i.e. datacenters) its in.
 */
export interface Location {
  /**
   * The standard reference name for the region e.g. us-east-1
   */
  code: string;
  /**
   * The availability zone/datacenter that the resource is in e.g. us-east-1a
   */
  zone?: string[];
}

/**
 * Details which identify a resource within the state
 */
export interface Resource {
  /**
   * Category tracks whether this resource is a higher level concept like an account, or a service of a resource
   */
  category: string;
  /**
   * Subcategory tracks the resource's more specific resource type e.g. sub-service entity type. Not set for higher level concepts
   */
  subcategory?: string;
  /**
   * The unique ID of the resource — either an account number or a resource ID
   */
  id: string;
  /**
   * The human-readable name of the resource
   */
  name: string;
  /**
   * The recorded description for the resource
   */
  description?: string;
  /**
   * The resource level policy which dictates access
   */
  policy?: string;
}

export interface Role {
  arn: string;
  label: string;
}

/**
 * The IAM roles associated with a resource. Supports resources with many roles assigned to varying lifecycles
 */
export interface IAM {
  roles: Role[];
}

/**
 * The audit details of any existing resource where available - tracks who created the resource and when.
 */
export interface Audit {
  createdAt?: number | null;
  createdBy?: string;
  versionNumber?: string;
}

/**
 * The domain names that a resource can be accessed at
 */
export interface DNS {
  /**
   * List of domain names at which a resource is accessible
   */
  domains: string[];
}

export type PublicIpStatus = "enabled" | "disabled";

export type AddressFamily = "ipv4" | "ipv6";

export interface ReservedAddresses {
  family: AddressFamily;
  cidrBlock: string;
  cidrBlockAssociationSets?: [
    {
      associationId: string;
      cidrBlock: string;
      state: string;
      stateMessage: string;
    },
  ];
  firstAddress?: string;
  lastAddress?: string;
}

export interface IpRange {
  family?: AddressFamily;
  cidrBlock?: string;
  description?: string;
}

export interface ReferencedAwsSecurityGroup {
  description?: string;
  securityGroupId?: string;
  securityGroupName?: string;
  referencedAccountId?: string;
  referencedVpcId?: string;
  vpcPeeringStatus?: string;
  vpcPeeringConnectionId?: string;
}

export interface PrefixLists {
  description?: string;
  prefixListId?: string;
}

export interface AwsNetworkingRules {
  referencedSecurityGroups?: ReferencedAwsSecurityGroup[];
  prefixLists?: PrefixLists[];
}

export interface NetworkRule {
  fromPort?: number;
  toPort?: number;
  protocol?: string;
  permittedIpRanges?: IpRange[];
  awsConfig?: AwsNetworkingRules;
}

/**
 * The network information for a scanned resource which aims to cover both resources being assigned an address
 * and the networking resource itself (VPC, subnet)
 */
export interface Network {
  /**
   * Information about the public IP of the resource
   */
  publicIp?: {
    status?: PublicIpStatus;
    address?: string;
  };
  /**
   * List of security group IDs that are associated with the resource
   */
  securityGroups?: string[];
  /**
   * The subnets that the resource is deployed into
   */
  targetSubnets?: string[];
  /**
   * The IPs that have been assigned to the resource within the private network.
   */
  assignedAddresses?: {
    ipv4?: string;
    ipv6?: string;
  };
  /**
   * The IP ranges reserved for a networking resource (VPC, subnet)
   */
  reservedAddresses?: ReservedAddresses[];
  /**
   * The information relating to a specific subnet
   */
  subnet?: {
    state?: string;
    ipv6Only?: boolean;
    availableAddressCount?: number;
  };
  /**
   * The information relating to a specific VPC.
   */
  vpc?: {
    id?: string;
    dhcpOptionsId?: string;
    state?: string;
    instanceTenancy?: string;
    default?: boolean;
  };

  attachedEni?: {
    interfaceId?: string;
    macAddress?: string;
  };
  rules?: NetworkRule[];
}

/**
 * Generic structure for tracking key value datatypes
 */
export interface KVPair {
  key?: string;
  value?: string;
}

/**
 * Structure for tracking the source of state that was scanned
 */
export interface Source<T> {
  command: string;
  parameters?: T;
}

/**
 * Structure for representing the relationship between resources and the load balancers that route to them
 */
export interface LoadBalancer {
  name?: string;
  port?: number;
  targetGroupArn?: string;
}

export type SizeUnit = "B" | "MB" | "MiB" | "GB" | "GiB";

export type TimeUnit = "s" | "ms" | "m" | "h" | "d";

export interface QualifiedMeasure<T> {
  unit: T;
  value: number;
}

export interface HealthcheckConfig {
  status?: string;
  gracePeriod?: QualifiedMeasure<TimeUnit>;
}

/**
 * Structure for tracking resources which have an associated encryption key
 */
export interface EncryptionConfig {
  keyId?: string;
}

/**
 * A TLS cipher suite supported by an endpoint
 */
export interface TlsCipher {
  /**
   * The cipher suite name as reported by the provider e.g. ECDHE-ECDSA-AES128-GCM-SHA256, TLS_AES_128_GCM_SHA256
   */
  name: string;
  /**
   * The server's preference order for the cipher where reported, lower values are preferred
   */
  priority?: number;
}

/**
 * A single endpoint on which a resource accepts (or makes) connections, and the TLS settings applied to it.
 * Resources with several listeners (e.g. a load balancer) have one endpoint per listener.
 */
export interface TlsEndpoint {
  /**
   * The port the endpoint listens on, where known
   */
  port?: number;
  /**
   * The protocol accepted on the endpoint as reported by the provider e.g. HTTPS, TLS, HTTP, TCP
   */
  protocol?: string;
  /**
   * The name of the TLS security policy applied to the endpoint e.g. ELBSecurityPolicy-TLS13-1-2-2021-06, TLSv1.2_2021
   */
  policy?: string;
  /**
   * The TLS protocol versions the endpoint can negotiate, where the policy can be resolved e.g. TLSv1.2, TLSv1.3
   */
  protocols?: string[];
  /**
   * The cipher suites the endpoint supports, ordered by the server's preference, where the policy can be resolved
   */
  ciphers?: TlsCipher[];
  /**
   * The minimum TLS protocol version the endpoint accepts, where the provider reports one
   */
  minimumProtocolVersion?: string;
  /**
   * The certificates (e.g. ACM or IAM certificate ARNs) presented by the endpoint
   */
  certificates?: string[];
}

/**
 * Structure for tracking the encryption in transit applied to a resource's endpoints
 */
export interface TlsConfig {
  /**
   * The endpoints exposed by the resource, and the TLS configuration of each
   */
  endpoints: TlsEndpoint[];
  /**
   * Whether the resource requires clients to connect over TLS, where the provider reports it
   */
  required?: boolean;
}

export interface DeadLetterConfig {
  targetId?: string;
}

/**
 * Base state type to be extended on a per-service basis with the service specific context to use for linking.
 * Attribute specific information can be found on each type.
 */
export interface BaseState<T = unknown> {
  $metadata: StateMetadata;
  $graph: GraphInfo;
  $source?: Source<T>;
  deadLetter?: DeadLetterConfig;
  tenant: Tenant;
  location?: Location;
  loadBalancers?: LoadBalancer[];
  resource: Resource;
  dns?: DNS;
  iam?: IAM;
  healthcheck?: HealthcheckConfig;
  network?: Network;
  audit?: Audit;
  tags?: KVPair[];
  encryption?: EncryptionConfig;
  tls?: TlsConfig;
}

/**
 * Generic type signature for any ode responsible for translating between data types
 */
type Translate<A, B> = (val: A) => B;

/**
 * Definition of a an entity's translators to convert the raw input state into the common schema
 */
export type ComponentFactory<Input, Schema = BaseState<unknown>> = {
  [ComponentName in keyof Schema]: Translate<Input, Schema[ComponentName]>;
};

export interface CommonEntity<Schema, RawState, TranslatedState = RawState> {
  version: string;
  selector: string;
  debugLabel: string;
  provider: string;
  command: string;
  category: string;
  subcategory: string;
  nodeType: string;

  // State returned from the connector has been through a JSON persistence
  // round-trip, so `Date` fields are actually ISO strings at runtime. The
  // `Serialized` wrappers make the declared types reflect that reality.
  getState: (
    state: Connector,
    context: AwsContext,
  ) => Promise<Serialized<RawState>[]>;
  components: ComponentFactory<Serialized<TranslatedState>, Schema>;
}

/**
 * Entity which can act directly on its raw state, and does not require any pre-processing before
 */
export interface SimpleEntity<Schema, RawState>
  extends CommonEntity<Schema, RawState> {
  translate?: never;
}

/**
 * Entity which needs to translate its stored raw state before it can produce the standard schema
 */
export interface TranslatedEntity<Schema, RawState, TranslatedState>
  extends CommonEntity<Schema, RawState, TranslatedState> {
  // `translate` builds the translated state from already-rehydrated raw state,
  // so its output carries the same serialized shape the components consume.
  translate: Translate<Serialized<RawState>, Serialized<TranslatedState>[]>;
}

/**
 * Discriminated union type for both simple and translated entities
 */
export type EntityETL<Schema, RawState, TranslatedState = RawState> =
  | SimpleEntity<Schema, RawState>
  | TranslatedEntity<Schema, RawState, TranslatedState>;

export type WithCallContext<T, Input> = T & {
  $metadata: CommandCallMetadata;
  $parameters?: Input;
};
