import { deleteCategory, updateCategory } from "@/server/admin";
import { body, idParam, route } from "@/server/http";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const input = await body(request);
  return route(() => updateCategory(idParam(id), input));
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  return route(() => deleteCategory(idParam(id)));
}
