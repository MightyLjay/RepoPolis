// Websites made with Java. A class shows a page by its name, a page is partly Java itself, and a form is sent to
// the address of a class, which a note above that class or the file "web.xml" gives.
import type { SourceFile } from "./types.ts";

const IS_JSP = /\.(jspf?|tagx?)$/i;
/** What Java fills in, or runs. The start of an address there is often the name of the site itself: "/shop/cart.jsp". */
export const isForJava = (path: string) => IS_JSP.test(path) || /\.(java|kt)$/.test(path);

/** The pieces of code between "<%" and "%>", in one pass, without the notes "<%-- … --%>". */
export function gapsOf(page: string): string[] {
  const gaps: string[] = [];
  for (let at = 0; ; ) {
    const open = page.indexOf("<%", at);
    if (open < 0) return gaps;
    const isNote = page.startsWith("--", open + 2);
    const close = page.indexOf(isNote ? "--%>" : "%>", open + 2);
    if (close < 0) return gaps;
    if (!isNote) gaps.push(page.slice(open + 2, close));
    at = close + 2;
  }
}

/** The Java in a page: the classes it imports, `<%@ page import="shop.Cart, shop.data.*" %>`, and its code. */
export function javaOnPage({ path, content }: SourceFile): { imports: string[]; code: string } | undefined {
  if (!IS_JSP.test(path)) return undefined;
  const gaps = gapsOf(content);
  const lists = gaps.filter((gap) => /^@\s*page\b/.test(gap)).flatMap((gap) => Array.from(gap.matchAll(/\bimport\s{0,10}=\s{0,10}["']([^"']{1,2000})["']/g), (m) => m[1]));
  const beans = Array.from(content.matchAll(/<jsp:useBean\s[^>]{0,300}?\b(?:class|type)\s?=\s?["']([\w.]{1,200})["']/g), (m) => m[1]);
  return {
    imports: [...lists.flatMap((list) => list.split(",")).map((name) => name.trim()).filter((name) => /^[\w.]+(\.\*)?$/.test(name)), ...beans],
    code: gaps.filter((gap) => !gap.startsWith("@")).map((gap) => gap.replace(/^[=!]/, "")).join(";\n"),
  };
}

/** A class of the project that answers an address: "login" → "src/shop/LoginServlet.java". */
export type Answering = Map<string, string[]>;

const plainAddress = (address: string) => address.trim().replace(/^\/+|\/+$/g, "");

/** Which class answers which address, by `@WebServlet("/login")` and by web.xml. `fileOf` finds the file of a class. */
export function servletsIn(sources: SourceFile[], fileOf: (name: string, from: string) => string | undefined): Answering {
  const answering: Answering = new Map();
  const add = (address: string, file: string) => {
    const name = plainAddress(address);
    // "*.do" and "/admin/*" stand for many addresses.
    if (name && !name.includes("*")) answering.set(name, [...(answering.get(name) ?? []), file]);
  };
  for (const { path, content } of sources) {
    if (/\.(java|kt)$/.test(path) && content.includes("@WebServlet")) {
      for (const [, inside] of content.matchAll(/@WebServlet\s*\(([^()]{1,1000})\)/g)) {
        for (const [, address] of inside.matchAll(/"(\/[^"\n]{1,200})"/g)) add(address, path);
      }
    } else if (/(^|\/)web\.xml$/i.test(path)) {
      const files = new Map(entriesOf(content, "servlet", "servlet-class").map(([name, ofClass]) => [name, fileOf(ofClass, path)]));
      for (const [name, address] of entriesOf(content, "servlet-mapping", "url-pattern")) {
        const file = files.get(name);
        if (file) add(address, file);
      }
    }
  }
  return answering;
}

/** Each `<kind>` in web.xml: the name of the servlet, with what `<wanted>` says. One can have several addresses. */
function entriesOf(xml: string, kind: string, wanted: string): [string, string][] {
  return xml.split(`<${kind}>`).slice(1).flatMap((part) => {
    const entry = part.split(`</${kind}>`, 1)[0];
    const said = (tag: string) => entry.split(`<${tag}>`).slice(1).map((rest) => rest.split("<", 1)[0].trim());
    const [name] = said("servlet-name");
    return name ? said(wanted).map((value): [string, string] => [name, value]) : [];
  });
}

/** The classes that web.xml names. */
export const classesInWebXml = ({ path, content }: SourceFile): string[] =>
  /(^|\/)web\.xml$/i.test(path) ? Array.from(content.matchAll(/<(?:servlet|filter|listener)-class>\s{0,50}([\w.]{1,200})/g), (m) => m[1]) : [];

/** The pages that web.xml names: `<welcome-file>index.jsp</welcome-file>`. */
export const pagesInWebXml = ({ path, content }: SourceFile): string[] =>
  /(^|\/)web\.xml$/i.test(path) ? Array.from(content.matchAll(/<(?:welcome-file|jsp-file|location)>\s{0,50}([\w./-]{1,200}\.\w{3,5})/g), (m) => m[1]) : [];

/** The addresses that a page's script asks for, `$.post("/shop/addToCart.do")`. "login" alone can be anything, like the name of a field. */
export const askedFor = (content: string): string[] =>
  Array.from(content.matchAll(/["'](\/?[\w.-]{1,80}(?:\/[\w.-]{1,80}){0,5})(?:\?[^"'\n]{0,200})?["']/g), (m) => m[1]).filter((address) => /^\/\w|\.(do|action)$|Servlet$/.test(address));

/** The class that answers an address. A site can stand in a folder of its own: "/shop/login" is "login" there. */
export function answers(answering: Answering, address: string): string[] | undefined {
  const name = plainAddress(address.replace(/^(\.{1,2}\/)+/, ""));
  return answering.get(name) ?? (address.startsWith("/") ? answering.get(name.slice(name.indexOf("/") + 1)) : undefined);
}
