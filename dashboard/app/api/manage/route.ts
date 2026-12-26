import { endpoint } from "@/lib/gateway";

const handle = (req: Request) => endpoint(req, "manage");
export { handle as GET, handle as POST };
