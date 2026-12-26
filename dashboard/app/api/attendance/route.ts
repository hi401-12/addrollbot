import { endpoint } from "@/lib/gateway";

const handle = (req: Request) => endpoint(req, "attendance");
export { handle as GET, handle as POST };
