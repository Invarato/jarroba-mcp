export function desenvuelveMermaid(texto: string): {
    codigo: string;
    salto: number;
    bloques: number;
} {
    const t = texto.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
    const todos = [...t.matchAll(/^[ \t]*(`{3,}|~{3,})[ \t]*(\w*)[^\n]*\n([\s\S]*?)(?:^[ \t]*\1[ \t]*$|$(?![\s\S]))/gm)];
    const suyos = todos.filter(m => /^mermaid$/i.test(m[2])), usa = suyos.length ? suyos : todos.filter(m => !m[2]);
    if (!usa.length)
        return { codigo: t, salto: 0, bloques: 1 };
    const m = usa[0], antes = m.index! + m[0].indexOf("\n") + 1;
    return { codigo: m[3], salto: t.slice(0, antes).split("\n").length - 1, bloques: usa.length };
}
