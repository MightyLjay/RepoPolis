import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch } from "../lib/local-answer.ts";
import { PagesByName } from "../lib/pages-by-name.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

/** A shop made with ASP.NET: controllers with views, and pages that have their code next to them. */
const SHOP = {
  "README.md": "# Pie shop\n\nA shop made with ASP.NET.\n",
  "Shop/Controllers/HomeController.cs": `using Microsoft.AspNetCore.Mvc;
using Shop.Data;
namespace Shop.Controllers;

public class HomeController : Controller
{
    private readonly IPieStore _pies;
    public HomeController(IPieStore pies) { _pies = pies; }

    public IActionResult Index()
    {
        return View(_pies.All());
    }

    public async Task<IActionResult> AboutAsync()
    {
        return View();
    }

    public IActionResult Closed() => View("Sorry");

    public IActionResult Order() => RedirectToAction("Pay", "Cart");
}
`,
  "Shop/Controllers/CartController.cs": "namespace Shop.Controllers;\n\npublic class CartController : Controller\n{\n    public IActionResult Index()\n    {\n        return View();\n    }\n\n    public IActionResult Pay()\n    {\n        return RedirectToPage(\"/Account/Login\");\n    }\n}\n",
  "Shop/Data/IPieStore.cs": "namespace Shop.Data;\n\npublic interface IPieStore\n{\n    IEnumerable<Pie> All();\n}\n",
  "Shop/Data/Pie.cs": "namespace Shop.Data;\n\npublic class Pie\n{\n    public string Name { get; set; }\n}\n",
  "Shop/ViewComponents/CartSummaryViewComponent.cs": "namespace Shop;\n\npublic class CartSummaryViewComponent : ViewComponent\n{\n    public IViewComponentResult Invoke()\n    {\n        return View(3);\n    }\n}\n",
  "Shop/Views/_ViewStart.cshtml": '@{\n    Layout = "_Layout";\n}\n',
  "Shop/Views/_ViewImports.cshtml": "@using Shop\n@using Shop.Data\n@addTagHelper *, Microsoft.AspNetCore.Mvc.TagHelpers\n",
  "Shop/Views/Home/Index.cshtml": '@model IEnumerable<Pie>\n@{\n    ViewData["Title"] = "Our pies";\n    var few = Model.Count() < 3;\n}\n@* <partial name="_Old" /> *@\n<h1>Pies</h1>\n@foreach (var pie in Model) {\n  <partial name="_PieCard" model="pie" />\n}\n<a asp-controller="Cart" asp-action="Index">Cart</a>\n',
  "Shop/Views/Home/About.cshtml": "<h1>About us</h1>\n",
  "Shop/Views/Home/_Old.cshtml": "<p>Old</p>\n",
  "Shop/Views/Cart/Index.cshtml": '<h1>Cart</h1>\n<a href="~/css/site.css">Style</a>\n@Html.Partial("~/Views/Shared/_PieCard.cshtml")\n<form asp-action="Pay" method="post"></form>\n',
  "Shop/Views/Shared/Sorry.cshtml": "<p>We're closed.</p>\n",
  "Shop/Views/Shared/_PieCard.cshtml": "@model Pie\n<div>@Model.Name</div>\n",
  "Shop/Views/Shared/_LoginPartial.cshtml": '<a asp-page="/Account/Login">Log in</a>\n',
  "Shop/Views/Shared/_Layout.cshtml": '<!DOCTYPE html>\n<html><head><title>@ViewData["Title"] - Pie shop</title>\n<link rel="stylesheet" href="~/css/site.css" />\n<link href="~/Shop.styles.css" rel="stylesheet" />\n<script src="~/lib/jquery/jquery.js"></script></head>\n<body>\n<partial name="_LoginPartial" />\n@await Component.InvokeAsync("CartSummary")\n@RenderBody()\n</body></html>\n',
  "Shop/Views/Shared/Components/CartSummary/Default.cshtml": "@model int\n<b>@Model pies</b>\n",
  "Shop/Pages/Account/Login.cshtml": '@page\n@model LoginModel\n@{ ViewData["Title"] = "Log in"; }\n<form method="post"><input asp-for="Name" /></form>\n<a asp-page="./Register">Register</a>\n',
  "Shop/Pages/Account/Login.cshtml.cs": 'namespace Shop.Pages.Account;\n\npublic class LoginModel : PageModel\n{\n    public IActionResult OnPost()\n    {\n        return RedirectToPage("./Register");\n    }\n}\n',
  "Shop/Pages/Account/Register.cshtml": "@page\n<h1>Register</h1>\n",
  "Shop/wwwroot/css/site.css": "body { margin: 0; }\n",
};

/** A blog made with Ruby on Rails. */
const BLOG = {
  "README.md": "# Blog\n\nA blog made with Ruby on Rails.\n",
  "config/routes.rb": "Rails.application.routes.draw do\n  resources :stories\nend\n",
  "app/controllers/application_controller.rb": "class ApplicationController < ActionController::Base\nend\n",
  "app/controllers/stories_controller.rb": 'class StoriesController < ApplicationController\n  layout "wide"\n\n  def index\n    @stories = Story.all\n  end\n\n  def newest\n    respond_to do |format|\n      format.html { render action: "index" }\n      format.json { render json: @stories }\n    end\n  end\n\n  def create\n    @story = Story.new\n    render :new unless @story.save\n  end\n\n  def search\n    render "shared/results"\n  end\nend\n',
  "app/controllers/admin/stories_controller.rb": "class Admin::StoriesController < ApplicationController\n  def index\n  end\nend\n",
  "app/models/story.rb": "class Story < ApplicationRecord\nend\n",
  "app/views/layouts/application.html.erb": '<!DOCTYPE html>\n<html><head><title><%= @title %></title></head><body><%= render "shared/menu" %><%= yield %></body></html>\n',
  "app/views/layouts/wide.html.erb": "<!DOCTYPE html>\n<html><body><%= yield %></body></html>\n",
  "app/views/shared/_menu.html.erb": '<%= link_to "New story", new_story_path %>\n',
  "app/views/shared/results.html.erb": "<h1>Found</h1>\n",
  "app/views/stories/index.html.erb": "<%# render 'old' %>\n<%= render partial: 'stories/story', collection: @stories %>\n<%= render @stories %>\n<%= Story.count %>\n",
  "app/views/stories/new.html.erb": "<%= content_for :title, 'Write a story' %>\n<%= render 'form', story: @story %>\n",
  "app/views/stories/_form.html.erb": "<%= form_with model: story do |f| %><%= f.submit %><% end %>\n",
  "app/views/stories/_story.html.erb": '<h2><%= link_to story.title, story_path(story) %></h2>\n',
  "app/views/stories/_old.html.erb": "<p>Old</p>\n",
  "app/views/admin/stories/index.html.erb": "<h1>All stories</h1>\n",
};

const to = async (file: string, project: Record<string, string>) => (await roadsFrom(file, project)).map((road) => road.replace(/^~/, "").replace(/^(Shop|app)\//, "")).sort();
const sentences = async (project: Record<string, string>) => {
  const map = await mapOf(project), purposes = purposesOf(map);
  return (path: string) => purposes.get(path)?.text;
};

test("a controller of ASP.NET leads to the pages it shows, which no path in it names", async () => {
  assert.deepEqual(await to("Shop/Controllers/HomeController.cs", SHOP), ["Controllers/CartController.cs", "Data/IPieStore.cs", "Views/Home/About.cshtml", "Views/Home/Index.cshtml", "Views/Shared/Sorry.cshtml"]);
  assert.deepEqual(await to("Shop/Controllers/CartController.cs", SHOP), ["Pages/Account/Login.cshtml", "Views/Cart/Index.cshtml"]);
  assert.deepEqual(await to("Shop/ViewComponents/CartSummaryViewComponent.cs", SHOP), ["Views/Shared/Components/CartSummary/Default.cshtml"]);
});

test("a page of ASP.NET leads to its parts, its layout, its code and the classes it shows", async () => {
  assert.deepEqual(await to("Shop/Views/Home/Index.cshtml", SHOP), ["Controllers/CartController.cs", "Data/Pie.cs", "Views/Shared/_PieCard.cshtml"]);
  assert.deepEqual(await to("Shop/Views/_ViewStart.cshtml", SHOP), ["Views/Shared/_Layout.cshtml"]);
  assert.deepEqual(await to("Shop/Views/Shared/_Layout.cshtml", SHOP), ["ViewComponents/CartSummaryViewComponent.cs", "Views/Shared/_LoginPartial.cshtml", "wwwroot/css/site.css"]);
  assert.deepEqual(await to("Shop/Views/Cart/Index.cshtml", SHOP), ["Controllers/CartController.cs", "Views/Shared/_PieCard.cshtml", "wwwroot/css/site.css"]);
  assert.deepEqual(await to("Shop/Pages/Account/Login.cshtml", SHOP), ["Pages/Account/Login.cshtml.cs", "Pages/Account/Register.cshtml"]);
  assert.deepEqual(await to("Shop/Pages/Account/Login.cshtml.cs", SHOP), ["Pages/Account/Register.cshtml"]);
});

test("files that ASP.NET makes or fetches by itself aren't called missing", async () => {
  const map = await mapOf(SHOP);
  assert.deepEqual(map.files.flatMap((f) => f.broken ?? []), []);
});

test("the parts of a site made with Blazor find each other by their names", async () => {
  const project = {
    "Admin/App.razor": "<Router AppAssembly=\"@typeof(Program).Assembly\"><RouteView DefaultLayout=\"@typeof(MainLayout)\" /></Router>\n",
    "Admin/Shared/MainLayout.razor": "@inherits LayoutComponentBase\n<NavMenu />\n@Body\n",
    "Admin/Shared/NavMenu.razor": '<NavLink class="nav-link" href="pies">Pies</NavLink>\n',
    "Admin/Shared/NavMenu.razor.css": ".nav-link { color: red; }\n",
    "Admin/Shared/Spinner.razor": "<div class=\"spinner\"></div>\n",
    "Admin/Pages/PieList.razor": '@page "/pies"\n@inject PieService Pies\n<PageTitle>All pies</PageTitle>\n<Spinner></Spinner>\n@code {\n  private List<Pie> pies;\n}\n',
    "Admin/Services/PieService.cs": "namespace Admin.Services;\n\npublic class PieService\n{\n}\n",
    "Admin/Models/Pie.cs": "namespace Admin.Models;\n\npublic class Pie\n{\n}\n",
  };
  assert.deepEqual(await roadsFrom("Admin/App.razor", project), ["~Admin/Shared/MainLayout.razor"]);
  assert.deepEqual(await roadsFrom("Admin/Shared/MainLayout.razor", project), ["~Admin/Shared/NavMenu.razor"]);
  assert.deepEqual(await roadsFrom("Admin/Shared/NavMenu.razor", project), ["~Admin/Pages/PieList.razor", "~Admin/Shared/NavMenu.razor.css"]);
  assert.deepEqual(await roadsFrom("Admin/Pages/PieList.razor", project), ["~Admin/Models/Pie.cs", "~Admin/Services/PieService.cs", "~Admin/Shared/Spinner.razor"]);
  assert.equal((await sentences(project))("Admin/Pages/PieList.razor"), 'The page "All pies".');
});

test("older sites of ASP.NET are connected too", async () => {
  const project = {
    "Web/Site.Master": '<%@ Master Language="C#" CodeBehind="Site.master.cs" %>\n<html><body><a href="~/About.aspx">About</a><asp:ContentPlaceHolder ID="Main" runat="server" /></body></html>\n',
    "Web/About.aspx": '<%@ Page Title="About" MasterPageFile="~/Site.Master" CodeBehind="About.aspx.cs" %>\n<%@ Register Src="~/Menu.ascx" TagName="Menu" TagPrefix="uc" %>\n<h2>About us</h2>\n',
    "Web/About.aspx.cs": 'namespace Web;\n\npublic partial class About : Page\n{\n    protected void Page_Load(object sender, EventArgs e) { }\n}\n',
    "Web/Menu.ascx": '<%@ Control Language="C#" %>\n<ul></ul>\n',
  };
  assert.deepEqual((await roadsFrom("Web/About.aspx", project)).map((r) => r.replace("~", "")).sort(), ["Web/About.aspx.cs", "Web/Menu.ascx", "Web/Site.Master"]);
  assert.deepEqual((await roadsFrom("Web/Site.Master", project)).map((r) => r.replace("~", "")), ["Web/About.aspx"]);
  assert.equal((await sentences(project))("Web/About.aspx.cs"), "The code behind a page: about.");
});

test("a controller of Ruby on Rails leads to the pages of its methods", async () => {
  assert.deepEqual(await to("app/controllers/stories_controller.rb", BLOG), ["controllers/application_controller.rb", "models/story.rb", "views/layouts/wide.html.erb", "views/shared/results.html.erb", "views/stories/index.html.erb", "views/stories/new.html.erb"]);
  assert.deepEqual(await to("app/controllers/admin/stories_controller.rb", BLOG), ["controllers/application_controller.rb", "views/admin/stories/index.html.erb"]);
});

test("a page of Ruby on Rails leads to its parts and to the code that answers its links", async () => {
  assert.deepEqual(await to("app/views/stories/index.html.erb", BLOG), ["models/story.rb", "views/stories/_story.html.erb"]);
  assert.deepEqual(await to("app/views/stories/new.html.erb", BLOG), ["views/stories/_form.html.erb"]);
  assert.deepEqual(await to("app/views/layouts/application.html.erb", BLOG), ["views/shared/_menu.html.erb"]);
  assert.deepEqual(await to("app/views/shared/_menu.html.erb", BLOG), ["controllers/stories_controller.rb"]);
});

test("a page without a name of its own is called after its folder, and parts and code are called what they are", async () => {
  const shop = await sentences(SHOP), blog = await sentences(BLOG);
  assert.equal(shop("Shop/Views/Home/Index.cshtml"), 'The page "Our pies".');
  assert.equal(shop("Shop/Views/Cart/Index.cshtml"), "A template for a page: cart.");
  assert.equal(shop("Shop/Views/Shared/_LoginPartial.cshtml"), "A part of a page: login.");
  assert.equal(shop("Shop/Views/Shared/Components/CartSummary/Default.cshtml"), "A part of a page: cart summary.");
  assert.equal(shop("Shop/Views/Shared/_Layout.cshtml"), "The layout around the pages: what they all have in common.");
  assert.equal(shop("Shop/Views/_ViewStart.cshtml"), "Runs before every page, mostly to choose the layout around it.");
  assert.equal(shop("Shop/Pages/Account/Login.cshtml.cs"), "The code behind a page: login.");
  const start = await sentences({
    "Bakery.Web/Pages/Index.cshtml": '@page\n@{ ViewData["Title"] = "Index"; }\n<h1>Welcome</h1>\n',
    "Bakery.Web/Pages/Index.cshtml.cs": "namespace Bakery.Web.Pages;\n\npublic class IndexModel : PageModel\n{\n}\n",
    "Bakery.Web/Pages/Cakes/Index.cshtml": '@page\n@{ ViewData["Title"] = "Index"; }\n<h1>Cakes</h1>\n',
    "Bakery.Web/Shared/MainLayout.razor": "@inherits LayoutComponentBase\n@Body\n",
  });
  assert.equal(start("Bakery.Web/Pages/Index.cshtml"), "The first page visitors see.");
  assert.equal(start("Bakery.Web/Pages/Index.cshtml.cs"), "The code behind the first page visitors see.");
  assert.equal(start("Bakery.Web/Pages/Cakes/Index.cshtml"), "A template for a page: cakes.");
  assert.equal(start("Bakery.Web/Shared/MainLayout.razor"), "The layout around the pages: what they all have in common.");
  assert.equal(blog("app/views/stories/new.html.erb"), 'The page "Write a story".');
  assert.equal(blog("app/views/admin/stories/index.html.erb"), "A template for a page: stories.");
});

test("a question about such a site shows the page and the code behind it", async () => {
  const answer = answerBySearch(await mapOf(SHOP), "How does the cart work?");
  const files = answer.stops.map((stop) => stop.path);
  assert.ok(files.includes("Shop/Controllers/CartController.cs"), files.join(", "));
  assert.ok(files.includes("Shop/Views/Cart/Index.cshtml"), files.join(", "));
});

test("finding pages by name stays quick, whatever is in them", () => {
  const long = 60_000, file = (path: string, content: string) => ({ path, content, bytes: content.length, language: "html" });
  const razor: [string, string][] = [
    ["a part that never ends", "<partial ".repeat(long)], ["a comment that never ends", "@*".repeat(long)], ["spaces", `@page${" ".repeat(long)}`],
    ["the same part again and again", "<Index />".repeat(long)], ["links without an end", 'Html.ActionLink("a", '.repeat(long / 4)], ["quotes", 'Layout = "'.repeat(long)],
  ];
  const many = Array.from({ length: 2000 }, (_, i) => file(`Pages/f${i}/Index.razor`, "<Index />"));
  for (const [name, content] of razor) for (const ending of ["razor", "cshtml"]) {
    const page = file(`Pages/All.${ending}`, content);
    const spent = quickest(400, () => { const pages = new PagesByName([...many.slice(0, 200), page]); return () => pages.usedBy(page); });
    assert.ok(spent < 400, `${name} in .${ending} took ${spent} ms`);
  }
  const rails = file("app/views/a/index.html.erb", "render ".repeat(long) + "a_".repeat(long) + "render(partial: ".repeat(long));
  assert.ok(quickest(400, () => { const pages = new PagesByName([rails]); return () => pages.usedBy(rails); }) < 400, "a page of Rails");
  const code = file("Controllers/AController.cs", "return View(".repeat(long));
  const symbols = Array.from({ length: 5000 }, (_, i) => ({ name: `m${i}`, kind: "method" as const, line: i, lines: 1 }));
  assert.ok(quickest(400, () => { const pages = new PagesByName([many[0], code]); return () => pages.usedBy(code, symbols); }) < 400, "a controller");
  const spent = quickest(1500, () => { const pages = new PagesByName(many); return () => many.forEach((page) => pages.usedBy(page)); });
  assert.ok(spent < 1500, `2,000 pages with the same name took ${spent} ms`);
});
