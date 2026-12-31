import assert from "node:assert/strict";
import { test } from "node:test";
import { askedFor, javaOnPage, pagesInWebXml, servletsIn } from "../lib/java-web.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { quotedUrls, viewNames, withoutComments } from "../lib/urls.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

const page = (title: string, body: string) => `<%@ page language="java" contentType="text/html; charset=UTF-8" %>\n<!DOCTYPE html>\n<html><head><title>${title}</title></head>\n<body>\n${body}\n</body></html>\n`;
const servlet = (name: string, address: string, body: string) => `package shop.web;

import javax.servlet.http.HttpServlet;

/**
 * Servlet implementation class ${name}
 */
@WebServlet("${address}")
public class ${name} extends HttpServlet {
  protected void doPost(HttpServletRequest request, HttpServletResponse response) {
    ${body}
  }
}
`;

/** A small shop as students make it: pages in "WebContent", and a class for every form. */
const SHOP = {
  "README.md": "# Corner shop\n\nA shop made with JSP and servlets.\n",
  "src/shop/web/LoginSrv.java": servlet("LoginSrv", "/LoginSrv", 'if (ok) response.sendRedirect("home.jsp?message=Welcome, " + name);\n    else request.getRequestDispatcher("login.jsp").forward(request, response);'),
  "src/shop/web/LogoutSrv.java": servlet("LogoutSrv", "/LogoutSrv", 'response.sendRedirect("login.jsp");'),
  "src/shop/web/AddToCart.java": servlet("AddToCart", "/AddToCart", 'response.sendRedirect(request.getContextPath() + "/cart.jsp");'),
  "src/shop/web/Checkout.java": servlet("Checkout", "/checkout.do", 'response.sendRedirect("./AddToCart?pid=" + pid);'),
  "src/shop/data/CartDao.java": "package shop.data;\n\npublic class CartDao {\n  public int count() { return 0; }\n}\n",
  "src/shop/data/OrderDao.java": "package shop.data;\n\npublic class OrderDao {\n  public int count() { return 0; }\n}\n",
  "src/shop/beans/Product.java": "package shop.beans;\n\npublic class Product {\n  private String name;\n  public String getName() { return name; }\n}\n",
  "WebContent/WEB-INF/web.xml": '<?xml version="1.0"?>\n<web-app>\n  <welcome-file-list><welcome-file>home.jsp</welcome-file></welcome-file-list>\n</web-app>\n',
  "WebContent/header.jsp": '<%@ page language="java" %>\n<html><head><title>Header</title></head><body>\n<a href="home.jsp">Home</a> <a href="./LogoutSrv">Log out</a>\n</body></html>\n',
  "WebContent/home.jsp": page("Corner shop", '<%@ include file="header.jsp" %>\n<%-- <a href="old.jsp">Old</a> --%>\n<a href="cart.jsp?id=<%=product.getId("x")%>">Cart</a>'),
  "WebContent/login.jsp": page("Log in", '<jsp:include page="header.jsp" />\n<form action="./LoginSrv" method="post"><input name="login"></form>'),
  "WebContent/cart.jsp": `<%@ page import="shop.data.*, shop.beans.Product, java.util.List" %>\n${page("Corner shop", '<%\n  int most = 3;\n  if (most < 4) { List<Product> all = new CartDao().all("<form action=\'nowhere.jsp\'>"); }\n%>\n<img src="${pageContext.request.contextPath}/img/cart.png">\n<script>$.post("/corner/checkout.do", {});</script>')}`,
  "WebContent/old.jsp": page("Old", "<p>Nobody comes here.</p>"),
  "WebContent/img/cart.png": "",
};

const to = async (file: string, project: Record<string, string>) => (await roadsFrom(file, project)).map((road) => road.replace(/^~/, "").split("/").slice(-1)[0]).sort();

test("a class made with Java is connected to the page it shows, and a form to the class that answers it", async () => {
  assert.deepEqual(await to("src/shop/web/LoginSrv.java", SHOP), ["home.jsp", "login.jsp"]);
  assert.deepEqual(await to("src/shop/web/AddToCart.java", SHOP), ["cart.jsp"]);
  assert.deepEqual(await to("src/shop/web/Checkout.java", SHOP), ["AddToCart.java"]);
  assert.deepEqual(await to("WebContent/login.jsp", SHOP), ["LoginSrv.java", "header.jsp"]);
  assert.deepEqual(await to("WebContent/WEB-INF/web.xml", SHOP), ["home.jsp"]);
});

test("a page made with JSP is connected to its parts, to other pages and to the classes in its code", async () => {
  // A link in a note is switched off, and what comes after the "?" says nothing about which page it is.
  assert.deepEqual(await to("WebContent/home.jsp", SHOP), ["cart.jsp", "header.jsp"]);
  assert.deepEqual(await to("WebContent/header.jsp", SHOP), ["LogoutSrv.java", "home.jsp"]);
  // "shop.data.*" is a whole folder, and the page's code only uses one class of it. "/corner" is the name of the site.
  assert.deepEqual(await to("WebContent/cart.jsp", SHOP), ["CartDao.java", "Checkout.java", "Product.java", "cart.png"]);
});

test("an address in web.xml leads to its class, also with the name of the site in front", async () => {
  const site = {
    "hotel/src/web/RoomList.java": "package web;\npublic class RoomList extends HttpServlet {}\n",
    "hotel/src/web/Forms.java": 'package web;\npublic class Forms extends HttpServlet {\n  void go() { response.sendRedirect("/hotel/jsp/rooms.jsp"); }\n}\n',
    "hotel/WebRoot/WEB-INF/web.xml": "<web-app>\n  <servlet>\n    <servlet-name>rooms</servlet-name>\n    <servlet-class>web.RoomList</servlet-class>\n  </servlet>\n  <servlet-mapping>\n    <servlet-name>rooms</servlet-name>\n    <url-pattern>/rooms.do</url-pattern>\n  </servlet-mapping>\n</web-app>\n",
    "hotel/WebRoot/jsp/rooms.jsp": page("Rooms", '<link rel="stylesheet" href="/hotel/css/base.css">\n<form action="/hotel/rooms.do"></form>'),
    "hotel/WebRoot/css/base.css": "body { color: red; }\n",
  };
  assert.deepEqual(await to("hotel/WebRoot/jsp/rooms.jsp", site), ["RoomList.java", "base.css"]);
  assert.deepEqual(await to("hotel/src/web/Forms.java", site), ["rooms.jsp"]);
  assert.deepEqual(await to("hotel/WebRoot/WEB-INF/web.xml", site), ["RoomList.java"]);
});

test("a site made with Spring is connected to its pages, and those to their layout", async () => {
  const java = "src/main/java/org/shop", pages = "src/main/resources/templates";
  const site = {
    [`${java}/OrderController.java`]: '@Controller\nclass OrderController {\n  private static final String FORM = "orders/form";\n  String list() { return "orders/list"; }\n  String save() { return ok ? "redirect:/orders" : "orders/form"; }\n  ModelAndView one() { return new ModelAndView("orders/one"); }\n}\n',
    [`${java}/Words.java`]: 'class Words {\n  String first() { return "orders/list"; }\n}\n',
    [`${pages}/orders/list.html`]: '<html th:replace="~{fragments/layout :: layout (~{::body})}">\n<body><h2>Orders</h2><div th:insert="fragments/menu :: menu"></div></body></html>\n',
    [`${pages}/orders/form.html`]: "<html><body>Form</body></html>\n",
    [`${pages}/orders/one.html`]: "<html><body>One</body></html>\n",
    [`${pages}/fragments/menu.html`]: "<nav>Menu</nav>\n",
    [`${pages}/fragments/layout.html`]: '<html><head><link rel="stylesheet" href="../../css/shop.css" th:href="@{/css/shop.css}"></head></html>\n',
    "src/main/resources/static/css/shop.css": "body { color: red; }\n",
  };
  assert.deepEqual(await to(`${java}/OrderController.java`, site), ["form.html", "list.html", "one.html"]);
  assert.deepEqual(await to(`${java}/Words.java`, site), [], "only a class that shows pages names them");
  assert.deepEqual(await to(`${pages}/orders/list.html`, site), ["layout.html", "menu.html"]);
  assert.deepEqual(await to(`${pages}/fragments/layout.html`, site), ["shop.css"]);
  const map = await mapOf(site), says = purposesOf(map);
  assert.equal(map.files.find((f) => f.path.endsWith("layout.html"))!.broken, undefined, "the first address is only for looking at the page without a server");
  assert.equal(says.get(`${pages}/fragments/menu.html`)!.text, "A part of a page: menu.");
  assert.match(says.get(`${pages}/fragments/layout.html`)!.text, /^The layout around the pages/);
});

test("parts that a project made for its own JSP pages are read too", async () => {
  const web = "src/main/webapp/WEB-INF";
  const site = {
    "src/main/java/shop/OwnerController.java": '@Controller\nclass OwnerController {\n  String find() { return "owners/find"; }\n}\n',
    [`${web}/jsp/owners/find.jsp`]: '<%@ taglib prefix="shop" tagdir="/WEB-INF/tags" %>\n<shop:layout pageName="owners"><h2>Find</h2></shop:layout>\n',
    [`${web}/tags/layout.tag`]: "<%@ tag %>\n<html><body><jsp:doBody/></body></html>\n",
  };
  assert.deepEqual(await to("src/main/java/shop/OwnerController.java", site), ["find.jsp"]);
  assert.deepEqual(await to(`${web}/jsp/owners/find.jsp`, site), ["layout.tag"]);
});

test("the files of a website made with Java say what they're for", async () => {
  const says = purposesOf(await mapOf(SHOP)), text = (path: string) => says.get(path)!.text;
  // "Servlet implementation class LoginSrv" is what Eclipse writes, not the author.
  assert.equal(text("src/shop/web/LoginSrv.java"), "Answers when a page asks for it or sends it a form: login.");
  assert.equal(text("WebContent/login.jsp"), 'The page "Log in".');
  assert.equal(text("WebContent/header.jsp"), "A part of a page: header.");
  assert.match(text("WebContent/WEB-INF/web.xml"), /^Settings for a website made with Java/);
  // Two pages with the same title, because one began as a copy of the other.
  assert.equal(text("WebContent/cart.jsp"), 'A page: cart. Its title, "Corner shop", is on other pages too.');
});

test("a question about logging in leads to the page and its class, and not to logging out", async () => {
  const map = await mapOf(SHOP), stops = (question: string) => answerBySearch(map, question).stops.map((s) => s.path.split("/").pop());
  assert.deepEqual(stops("How does logging in work?").slice(0, 2).sort(), ["LoginSrv.java", "login.jsp"]);
  assert.ok(!stops("How does logging in work?").includes("LogoutSrv.java"));
  assert.equal(stops("How does logging out work?")[0], "LogoutSrv.java");
});

test("the first tour of a site stops at one thing that every page takes in, and then at the code", async () => {
  const site: Record<string, string> = { ...SHOP, "WebContent/footer.jsp": "<%@ page %>\n<p>Bye</p>\n", "WebContent/shop.css": "body { color: red; }\n" };
  for (const name of ["a", "b", "c", "d"]) {
    site[`WebContent/${name}.jsp`] = page(name, '<link rel="stylesheet" href="shop.css">\n<jsp:include page="header.jsp"/><jsp:include page="footer.jsp"/>');
    site[`src/shop/web/Buy${name.toUpperCase()}.java`] = `package shop.web;\nimport shop.data.CartDao;\nclass Buy${name.toUpperCase()} {\n  CartDao cart = new CartDao();\n}\n`;
    site[`src/shop/web/Pay${name.toUpperCase()}.java`] = `package shop.web;\nclass Pay${name.toUpperCase()} {}\n`;
  }
  const stops = highlightsTour(await mapOf(site)).stops.map((s) => s.path.split("/").pop());
  assert.ok(stops.includes("CartDao.java"), stops.join(", "));
  assert.equal(stops.filter((name) => ["header.jsp", "footer.jsp", "shop.css"].includes(name!)).length, 1, stops.join(", "));
});

test("a page for PHP's Zend and Laminas is read as PHP", async () => {
  const site = { "view/shop/index.phtml": '<h1><?php echo $this->title; ?></h1>\n<img src="/logo.png">\n', "public/logo.png": "" };
  const map = await mapOf(site);
  assert.equal(map.files.find((f) => f.path.endsWith(".phtml"))!.language, "php");
  assert.deepEqual(await to("view/shop/index.phtml", site), ["logo.png"]);
});

test("files that were made to be slow are still read quickly", () => {
  const jsp = (content: string) => ({ path: "a.jsp", content, bytes: 0 }), xml = (content: string) => ({ path: "web.xml", content, bytes: 0 });
  const many = (text: string, size = 300_000) => text.repeat(Math.ceil(size / text.length));
  const work: [string, () => unknown][] = [
    ["gaps without an end", () => javaOnPage(jsp(many("<%")))],
    ["notes without an end", () => withoutComments(many("<%--"))],
    ["imports", () => javaOnPage(jsp(`<%@ page ${many("import ")}%>`))],
    ["beans", () => javaOnPage(jsp(many("<jsp:useBean class ")))],
    ["parts", () => viewNames("html", many('<%@ taglib prefix="a" tagdir="/a" %><%@ include file ='))],
    ["layouts", () => viewNames("html", many('th:replace="~{ '))],
    ["pages of Spring", () => viewNames("java", `@Controller ${many("return ")}${many("String A = ")}${many("? ")}`)],
    ["redirects", () => viewNames("java", many("sendRedirect("))],
    ["pages in quotes", () => quotedUrls(many('"a.jsp?'), "html")],
    ["addresses", () => askedFor(many('"/a/b/c'))],
    ["servlets", () => servletsIn([{ path: "A.java", content: many('@WebServlet("/a"'), bytes: 0 }], () => undefined)],
    ["web.xml", () => servletsIn([xml(many("<servlet><servlet-name>"))], () => undefined)],
    ["pages in web.xml", () => pagesInWebXml(xml(many("<location> ")))],
  ];
  for (const [name, run] of work) {
    const spent = quickest(400, () => run);
    assert.ok(spent < 400, `${name} took ${spent} ms`);
  }
});
