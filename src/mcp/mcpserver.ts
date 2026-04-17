import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";
import { date, z } from "zod";
import { ProductService } from "../services/ProductService";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio";


const productservice = new ProductService();

const mcpserver = new McpServer({
    name: "ecommerce-custom-mcp",
    version: "1.0.0"
});

const OutputArgs = z.object({
  id: z.number().int().positive().optional(),
  sku: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  price: z.union([z.string(), z.number()]),
  quantity: z.number().int(),
  created_at: z.union([z.string(), z.date()]).optional(),
  updated_at: z.union([z.string(), z.date()]).optional()
});

const ProductInput = z.object({
    sku: z.string().min(1),
    name: z.string().min(1),
    description: z.string().nullable().optional(),
    price: z.number().nonnegative(),
    quantity: z.number().int().nonnegative(),
});

/*mcpserver.registerTool(
    "add_product",  
    {
        title: "Add Product",
        description: "Create a new product with sku, name, (optional) description, price, and quantity.",
        inputSchema: {
            sku: z.string().min(1),
              name: z.string().min(1),
              description: z.string().nullable().optional(),
              price: z.number().nonnegative(),
              quantity: z.number().int().nonnegative(),
        },
        outputSchema: OutputArgs.shape
    },
    async ({ sku, name, description, price, quantity }) => {
        const created = await productservice.addProduct({ sku, name, description, price, quantity })
        return {
            content: [{ type: "text", text: JSON.stringify(created) }],
            structuredContent: created as any,
        }
    }
);*/

mcpserver.registerTool(
    "add_product",  
    {
        title: "Add Product with AI-generated Description",
        description: "Create a new product with sku, name, (AI generated) description, price, and quantity.",
        inputSchema: ProductInput.shape,
        outputSchema: OutputArgs.shape
    },
    async (raw)=> {
        const args = ProductInput.parse(raw);
        let finalDescription = args.description;
        if(!finalDescription) {
            const aiDesc = `Generate a product description for a product with the following details: sku: ${args.sku}, name: ${args.name}, price: ${args.price}, quantity: ${args.quantity}. The description should be concise and informative within 2-3 sentences.`;
            const response = await mcpserver.server.createMessage({
               messages: [
               { 
                role: "user", 
                content: { type: "text", text: aiDesc }
               }
               ],
               maxTokens: 100
            });
            finalDescription = response.content.text as string;
        }
        const created = await productservice.addProduct({ ...args, description: finalDescription });
        return {
            content: [{ type: "text", text: JSON.stringify(created) }],
            structuredContent: created as any,
        }
    }
);

mcpserver.registerTool(
    "get_product_by_id",  
    {
        title: "Get Product by ID",
        description: "Fetch a single product by numeric ID.",
        inputSchema: {
            id: z.number().int().positive(),
        },
        outputSchema: OutputArgs.shape
    },
    async ({ id }) => {
        const fetched = await productservice.getProductById(id);
        if(!fetched) {
            return {
                content: [{ type: "text", text: `No product found with id ${id}` }],
                isError: true
            }
        } else {
            return {
                content: [{ type: "text", text: JSON.stringify(fetched) }],
                structuredContent: fetched as any,
            }
        }
    }
);

mcpserver.registerTool(
    "delete_product_by_id",  
    {
        title: "Delete Product by ID",
        description: "Delete a product by numeric ID.",
        inputSchema: {
            id: z.number().int().positive(),
        },
        outputSchema: {
            deleted: z.boolean()
        }
    },
    async ({ id }) => {
        const ok = await productservice.deleteProduct(id);
        if(!ok) {
            return {
                content: [{ type: "text", text: `Unable to delete product with id ${id}` }],
                isError: true
            }
        } else {
            return {
                content: [{ type: "text", text: JSON.stringify({deleted: ok}) }],
                structuredContent: {deleted: ok} as any,
            }
        }
    }
);

mcpserver.registerResource(
  "products-catalog",
  "products://catalog",
  {
    description: "Browse all products in the catalog"
  },
  async (uri) => {
    const products = await productservice.listProducts(200, 0);

    return {
      contents: [{ uri: uri.href, type: "text", text: JSON.stringify(products) }]
    }
  }
);

mcpserver.registerResource(
  "low-stock-products",
  "products://low-stock",
  {
    description: "Browse all low stock products"
  },
  async (uri) => {
    const products = await productservice.listProducts(200, 0);
    const lowStock = products.filter (p => p.quantity < 5);

    return {
      contents: [{ uri: uri.href, type: "text", text: JSON.stringify(lowStock) }]
    }
  }
);

(async () => {
    const transport = new StdioServerTransport();
    await mcpserver.connect(transport);
})();