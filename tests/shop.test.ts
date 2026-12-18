import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { categories, changeProductPrices, product, productPage, saveCategory, saveProduct } from "../lib/catalog";
import { categoryOptions, categoryPath, categoryTree } from "../lib/category-tree";
import { cancelOrder, cartAvailability, order, quote, createOrder, settle } from "../lib/checkout";
import { Pool } from "pg";
import { addresses, customerOrders } from "../lib/profile";
import { db, closeDb } from "../lib/db";
import { saveDiscount, suggestDiscountCode } from "../lib/discounts";
import { isZarinpalEnabled, readCredential, saveCredential, saveZarinpalSettings } from "../lib/integration-settings";
import { digipayStatus, receiveDigipay } from "../lib/digipay";
import { migrate } from "../lib/migrations";
import { productStructuredData } from "../lib/product-structured-data";
import { categorySpecifications, missingSpecifications, productSearchMetadata } from "../lib/product-seo";
import { gatewayLink, initiate, recheck, resumePayment, verify } from "../lib/payment";
import { torobpayStatus } from "../lib/torobpay";
import { zibalMerchant, zibalStatus } from "../lib/zibal";
import { rules, saveRule } from "../lib/shipping";
import { cartSnapshotSchema, saveCartSnapshot, shoppingCartPage } from "../lib/shopping-carts";
import { POST as upload } from "../app/api/uploads/route";
import { checkout } from "../app/actions";
import { GET as returnFromZibal } from "../app/payment/zibal/return/route";
import { GET as readUpload } from "../app/uploads/[file]/route";
import { uploadMedia } from "../components/media-library";
import { NextRequest } from "next/server";

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error("TEST_DATABASE_URL must point to a PostgreSQL database for tests.");
const schema = `unishop_test_${randomUUID().replaceAll("-","")}`;
const management = new Pool({ connectionString:testUrl });
const url = new URL(testUrl);
url.searchParams.set("options",`-c search_path=${schema}`);
process.env.DATABASE_URL = url.href;
process.env.APP_URL = "http://127.0.0.1:3000";
before(async () => {
  await management.query(`CREATE SCHEMA ${schema}`);
  await migrate();
});
after(async () => {
  await closeDb();
  try {
    await management.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await management.end();
  }
});

const customer = { name:"مشتری نمونه", mobile:"09120000000", province:"تهران" as const,
  city:"تهران", address:"نشانی نمونه برای ارسال", postalCode:"1234567890" };
const baseOffer = { price:100000,weight:150,stock:1,sku:"",image:"",active:true,options:{} };
const baseRule = { id:"",name:"ارسال معمولی",priority:100,fee:20000,provinces:[],categories:[],
  minQuantity:null,maxQuantity:null,minWeight:null,maxWeight:null,minSubtotal:null,maxSubtotal:null };
const baseProduct = { title:"کالای آزمایشی",description:"",image:"",kind:"simple",status:"published",attributes:[] };

test("سبد مهمان با ورود مشتری شناسایی می‌شود و تغییر قدیمی سبد خالی را برنمی‌گرداند", async () => {
  const customerId = randomUUID();
  const mobile = "09123333333";
  await db().query("INSERT INTO customers(id,mobile) VALUES ($1,$2)", [customerId, mobile]);
  const productId = await saveProduct({ ...baseProduct, categoryId:"", offers:[{
    ...baseOffer, id:randomUUID(), sku:randomUUID(), salePrice:80000,
  }] });
  const offer = (await product(productId)).offers[0];
  const guest = { id:randomUUID().replaceAll("-", ""), customerId:null, revision:1,
    items:[{ id:offer.id, quantity:2 }, { id:randomUUID(), quantity:1 }] };
  assert.equal(cartSnapshotSchema.safeParse({ ...guest, items:[guest.items[0], guest.items[0]] }).success, false);
  await saveCartSnapshot(guest);
  let [cart] = (await shoppingCartPage(1)).items;
  assert.equal(cart.mobile, null);
  assert.deepEqual(cart.items, [{ id:offer.id, quantity:2, productId, title:baseProduct.title,
    price:80000, purchasable:false, variant:"" }]);

  await saveCartSnapshot({ ...guest, customerId });
  await saveCartSnapshot(guest);
  [cart] = (await shoppingCartPage(1)).items;
  assert.equal(cart.mobile, mobile);
  await saveCartSnapshot({ ...guest, customerId, revision:2, items:[] });
  await saveCartSnapshot(guest);
  assert.deepEqual((await shoppingCartPage(1)).items, []);
});

test("تنظیمات سئوی کالا و دسته ذخیره می‌شوند و با فراخوانی قدیمی پاک نمی‌شوند", async () => {
  const category = `ماگ ${randomUUID()}`;
  await saveCategory("", category, "", "ظرفیت، جنس\nجنس");
  const group = (await categories({ includeSeoSpecs:true })).find(item => item.name === category)!;
  assert.deepEqual(categorySpecifications(group.seoSpecs), ["ظرفیت","جنس"]);
  assert.deepEqual(missingSpecifications(categorySpecifications(group.seoSpecs),"ظرفیت ۳۵۰ میلی‌لیتر",[]), ["جنس"]);
  await saveCategory(group.id, category, "");
  assert.equal((await categories({ includeSeoSpecs:true })).find(item => item.id === group.id)?.seoSpecs, "ظرفیت\nجنس");

  const input = {
    ...baseProduct, title:"ماگ سفید", description:"   توضیح   ماگ   ", categoryId:group.id,
    offers:[{ ...baseOffer,id:randomUUID(),sku:randomUUID() }],
  };
  const id = await saveProduct({ ...input, seoTitle:"ماگ سرامیکی سفید", seoDescription:"متن اختصاصی ماگ" });
  await saveProduct({ ...input,id });
  const saved = (await product(id,true))!;
  assert.deepEqual(productSearchMetadata(saved.title,saved.description,"فروشگاه",saved.seoTitle,saved.seoDescription),
    { title:"ماگ سرامیکی سفید",description:"متن اختصاصی ماگ" });
  await saveProduct({ ...input,id,seoTitle:"",seoDescription:"" });
  const cleared = (await product(id,true))!;
  assert.deepEqual(productSearchMetadata(cleared.title,cleared.description,"فروشگاه",cleared.seoTitle,cleared.seoDescription),
    { title:"ماگ سفید",description:"توضیح ماگ" });
});

test("لینک‌های خرید کالا ثبت، ویرایش و حذف می‌شوند", async () => {
  const basalamUrl = "https://basalam.com/shop/product/123";
  const installment = { url:"https://example.com/installments",type:"installment" };
  const input = {
    ...baseProduct, categoryId:"",
    offers:[{ ...baseOffer,id:randomUUID(),sku:randomUUID() }],
  };
  const id = await saveProduct(input);
  assert.equal((await product(id)).basalamUrl,"");
  assert.equal((await product(id)).alternativePurchase,null);

  const edit = { ...input,id,basalamUrl,alternativePurchase:installment };
  await saveProduct(edit);
  await saveProduct({ ...input,id });
  const saved = await product(id,true);
  assert.equal(saved.basalamUrl,basalamUrl);
  assert.deepEqual(saved.alternativePurchase,installment);

  await assert.rejects(() => saveProduct({ ...edit,basalamUrl:"https://example.com/shop/product/123" }),/لینک صفحهٔ کالا در باسلام/);
  await assert.rejects(() => saveProduct({ ...edit,alternativePurchase:{ ...installment,url:"javascript:alert(1)" } }),/لینک معتبر/);
  await assert.rejects(() => saveProduct({ ...edit,alternativePurchase:{ ...installment,type:"" } }),/نوع خرید جایگزین/);

  const cheaper = { url:"https://example.com/sale",type:"cheaper" };
  await saveProduct({ ...edit,alternativePurchase:cheaper });
  assert.deepEqual((await product(id,true)).alternativePurchase,cheaper);
  await saveProduct({ ...edit,basalamUrl:"",alternativePurchase:null });
  const cleared = await product(id,true);
  assert.equal(cleared.basalamUrl,"");
  assert.equal(cleared.alternativePurchase,null);
});

test("رسانهٔ باسلام بین کالاها دوباره استفاده می‌شود و در صورت خطا آدرس قبلی حفظ می‌شود", async t => {
  const source = "https://statics.basalam.com/test/photo.png";
  const video = "https://statics.basalam.com/test/video.mp4";
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSLsAAAAASUVORK5CYII=","base64");
  const mp4 = Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from("ftypisom"),Buffer.alloc(12)]);
  const fetchMedia = t.mock.method(globalThis,"fetch",async (url: string) => {
    if (url === source) return new Response(png);
    if (url === video) return new Response(mp4);
    return new Response(null,{ status:404 });
  });
  const previousDir = process.env.UNISHOP_DATA_DIR;
  const directory = await mkdtemp(join(tmpdir(),"unishop-images-"));
  process.env.UNISHOP_DATA_DIR = directory;
  try {
    const input = {
      ...baseProduct, categoryId:"", image:source, imageAlt:"  عکس اصلی کالا  ",
      gallery:[{ kind:"image",url:source,alt:"نمای نزدیک کالا" },{ kind:"video",url:video }],
      offers:[{ ...baseOffer,id:randomUUID(),sku:randomUUID(),image:source }],
    };
    const id = await saveProduct(input);
    const saved = await product(id);
    assert.match(saved.image,/^\/uploads\/[a-f0-9]{36}\.png$/);
    assert.equal(saved.gallery[0].url,saved.image);
    assert.equal(saved.imageAlt,"عکس اصلی کالا");
    assert.deepEqual(saved.gallery[0],{ kind:"image",url:saved.image,alt:"نمای نزدیک کالا" });
    const savedVideo = saved.gallery[1];
    assert.equal(savedVideo.kind,"video");
    assert.match(savedVideo.url,/^\/uploads\/[a-f0-9]{36}\.mp4$/);
    assert.equal(saved.offers[0].image,saved.image);
    assert.deepEqual(await readFile(join(directory,"uploads",saved.image.split("/").at(-1)!)),png);
    assert.deepEqual(await readFile(join(directory,"uploads",savedVideo.url.split("/").at(-1)!)),mp4);
    const secondId = await saveProduct({ ...input,offers:[{ ...input.offers[0],id:randomUUID(),sku:randomUUID() }] });
    assert.deepEqual((await product(secondId)).gallery,saved.gallery);
    assert.equal(fetchMedia.mock.callCount(),2);
    await assert.rejects(() => saveProduct({ ...input,id,image:`${source}?missing` }),/کپی عکس/);
    await assert.rejects(() => saveProduct({ ...input,id,gallery:[{ kind:"video",url:source }] }),/کپی ویدئو/);
    assert.deepEqual((await product(id)).gallery,saved.gallery);
  } finally {
    if (previousDir === undefined) delete process.env.UNISHOP_DATA_DIR;
    else process.env.UNISHOP_DATA_DIR = previousDir;
    await rm(directory,{ recursive:true,force:true });
  }
});

test("ویدئوی ۴۱ مگابایتی از پنل آپلود می‌شود و در گالری محصول ذخیره می‌شود", async t => {
  const origin = "http://127.0.0.1:3000";
  const adminId = randomUUID();
  const token = randomUUID();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db().query("INSERT INTO admins (id,username,password) VALUES ($1,$1,'')", [adminId]);
  await db().query("INSERT INTO sessions (token,admin_id,expires) VALUES ($1,$2,$3)",
    [tokenHash,adminId,Date.now()+60_000]);

  const directory = await mkdtemp(join(tmpdir(),"unishop-video-upload-"));
  const previousDir = process.env.UNISHOP_DATA_DIR;
  process.env.UNISHOP_DATA_DIR = directory;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.UNISHOP_DATA_DIR;
    else process.env.UNISHOP_DATA_DIR = previousDir;
    await rm(directory,{ recursive:true,force:true });
  });

  const sample = await readFile(join("public","demo","sadena-wool.mp4"));
  // Pad the playable MP4 with a free-space box instead of storing a large fixture.
  const padding = Buffer.alloc(41 * 1024 * 1024 - sample.length);
  padding.writeUInt32BE(padding.length);
  padding.write("free",4,"ascii");
  const file = new File([sample,padding],"product.mp4",{ type:"video/mp4" });

  const nextHeaders = createRequire(__filename)("next/headers") as typeof import("next/headers");
  t.mock.method(globalThis,"fetch",async (path: string, init: RequestInit) => {
    const request = new NextRequest(new Request(new URL(path,origin),init));
    request.headers.set("Origin",origin);
    request.cookies.set("unishop-admin",token);
    t.mock.method(nextHeaders,"cookies",async () => request.cookies);
    return upload(request);
  });
  const media = await uploadMedia(file);
  assert.equal(media.kind,"video");
  assert.match(media.url,/^\/uploads\/[a-f0-9-]{36}\.mp4$/);

  const id = await saveProduct({
    ...baseProduct,categoryId:"",gallery:[media],offers:[{ ...baseOffer,id:randomUUID(),sku:randomUUID() }],
  });
  assert.deepEqual((await product(id,true))!.gallery,[media]);

  const name = media.url.split("/").at(-1)!;
  const request = new Request(`${origin}${media.url}`,{ headers:{ Range:"bytes=0-63" } });
  const response = await readUpload(request,{ params:Promise.resolve({ file:name }) });
  assert.equal(response.status,206);
  assert.equal(response.headers.get("content-type"),"video/mp4");
  assert.equal(response.headers.get("content-range"),`bytes 0-63/${file.size}`);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),sample.subarray(0,64));
});

test("پنل برای پاسخ HTML با وضعیت ۴۱۳ پیام حجم فایل را نمایش می‌دهد", async t => {
  t.mock.method(globalThis,"fetch",async () => new Response("<h1>413 Request Entity Too Large</h1>",{
    status:413,headers:{ "Content-Type":"text/html" },
  }));
  const file = new File(["video"],"product.mp4",{ type:"video/mp4" });
  await assert.rejects(() => uploadMedia(file),{ message:"حجم فایل از سقف مجاز آپلود بیشتر است." });
});

test("دیتای ساختاریافتهٔ کالای متغیر قیمت، عکس و موجودی هر مدل را از پیشنهاد همان مدل می‌گیرد", async () => {
  const id = await saveProduct({
    ...baseProduct, kind:"variable", categoryId:"", image:"/demo/cover.jpg",
    attributes:[{ id:"color",name:"رنگ",values:[{ id:"blue",name:"آبی" },{ id:"black",name:"مشکی" }] }],
    offers:[
      { ...baseOffer,id:randomUUID(),sku:randomUUID(),options:{ color:"blue" },salePrice:80000,image:"/demo/blue.jpg" },
      { ...baseOffer,id:randomUUID(),sku:randomUUID(),options:{ color:"black" } },
    ],
  });
  const item = await product(id);
  const [blue,black] = item.offers;
  await db().query("UPDATE offers SET stock=0 WHERE id=$1",[black.id]);
  const saved = await product(id);
  const markup = productStructuredData(saved,saved.offers);
  assert.ok("hasVariant" in markup && markup.hasVariant);
  assert.equal(markup["@type"],"ProductGroup");
  assert.equal(markup.productGroupID,id);
  assert.deepEqual(markup.variesBy,["https://schema.org/color"]);
  assert.equal(markup.hasVariant[0].sku,blue.sku);
  assert.equal(markup.hasVariant[0].image,"http://127.0.0.1:3000/demo/blue.jpg");
  assert.deepEqual(markup.hasVariant[0].offers,{
    "@type":"Offer", url:`${markup.url}?offer=${blue.id}`, price:800000,priceCurrency:"IRR",
    availability:"https://schema.org/InStock",
  });
  assert.equal(markup.hasVariant[1].image,"http://127.0.0.1:3000/demo/cover.jpg");
  assert.equal(markup.hasVariant[1].offers.availability,"https://schema.org/OutOfStock");
});

async function inventory(stock = 1, categoryId = "") {
  const offer = { ...baseOffer,id:randomUUID(),sku:randomUUID(),stock };
  const id = await saveProduct({ ...baseProduct,categoryId,offers:[offer] });
  return { id,offer,lines:[{ id:offer.id,quantity:1 }] };
}

test("تغییر گروهی قیمت روی کالاهای انتخاب‌شده و تنوع‌های قیمت‌دار اعمال می‌شود", async t => {
  const simple = await inventory();
  const other = await inventory();
  const blue = { ...baseOffer, id:randomUUID(), sku:randomUUID(), options:{ color:"blue" }, price:50000, salePrice:40000 };
  const black = { ...baseOffer, id:randomUUID(), sku:randomUUID(), options:{ color:"black" }, price:0, active:false };
  const archived = { ...baseOffer, id:randomUUID(), sku:randomUUID(), options:{ color:"red" } };
  const variable = { ...baseProduct, kind:"variable", categoryId:"",
    attributes:[{ id:"color", name:"رنگ", values:[{ id:"blue", name:"آبی" }, { id:"black", name:"مشکی" }, { id:"red", name:"قرمز" }] }],
    offers:[blue, black, archived] };
  const variableId = await saveProduct(variable);
  t.after(async () => {
    const ids = [simple.id, other.id, variableId];
    await db().query("DELETE FROM offers WHERE product_id=ANY($1::text[])", [ids]);
    await db().query("DELETE FROM products WHERE id=ANY($1::text[])", [ids]);
  });
  const before = { ...variable, id:variableId, offers:[
    { ...blue, expectedPrice:{ price:blue.price, salePrice:blue.salePrice } }, black,
  ] };
  await saveProduct(before);
  const apply = (direction: string, mode: string, value: string) => {
    const form = new FormData();
    form.append("productId", simple.id);
    form.append("productId", variableId);
    form.set("direction", direction);
    form.set("mode", mode);
    form.set("value", value);
    return changeProductPrices(form);
  };
  assert.equal(await apply("increase", "percent", "۱۲٫۵"), 2);
  await assert.rejects(() => saveProduct(before), /قیمت کالا پس از باز شدن فرم تغییر کرده/);
  assert.equal(await apply("decrease", "fixed", "۵٬۰۰۰"), 2);
  assert.equal((await product(simple.id)).offers[0].price, 107500);
  assert.equal((await product(other.id)).offers[0].price, 100000);
  const variablePrices = async () => Object.fromEntries((await product(variableId)).offers
    .map(offer => [offer.id, [offer.price, offer.salePrice]]));
  assert.deepEqual(await variablePrices(), { [blue.id]:[51250, 40000], [black.id]:[0, null] });
  assert.equal((await db().query("SELECT price FROM offers WHERE id=$1", [archived.id])).rows[0].price, 100000);
  await assert.rejects(() => apply("decrease", "fixed", "40000"), {
    message:`قیمت تخفیف‌دار «${variable.title}» (کد تنوع ${blue.sku}) پس از تغییر صفر یا منفی می‌شود.`,
  });
  await assert.rejects(() => apply("decrease", "fixed", "110000"), /قیمت اصلی .* صفر یا منفی می‌شود/);
  await assert.rejects(() => apply("increase", "fixed", "1000000000"), /قیمت اصلی .* از سقف .* بیشتر می‌شود/);
  assert.equal((await product(simple.id)).offers[0].price, 107500);
  assert.deepEqual(await variablePrices(), { [blue.id]:[51250, 40000], [black.id]:[0, null] });
  await saveProduct({ ...variable, id:variableId, offers:[{ ...blue, price:4, salePrice:3 }, black] });
  await assert.rejects(() => apply("decrease", "percent", "40"), /پس از گرد کردن با قیمت اصلی برابر می‌شود/);
  assert.deepEqual(await variablePrices(), { [blue.id]:[4, 3], [black.id]:[0, null] });
});

test("قیمت با تخفیف ذخیره و در سبد و سفارش اعمال می‌شود", async () => {
  const { id,offer,lines } = await inventory(2);
  const input = { ...baseProduct,id,categoryId:"",offers:[{ ...offer,salePrice:75000 }] };
  const shipping = { ...baseRule,id:randomUUID(),name:"ارسال کالای تخفیف‌دار",priority:0,fee:5000,
    minSubtotal:70000,maxSubtotal:80000 };
  await db().query("INSERT INTO shipping (id,priority,config) VALUES ($1,$2,$3)",
    [shipping.id,shipping.priority,JSON.stringify(shipping)]);
  try {
    assert.equal((await product(id))?.offers[0].salePrice,null);
    await assert.rejects(() => saveProduct({ ...input,offers:[{ ...offer,salePrice:offer.price }] }),
      /کمتر از قیمت اصلی/);
    await saveProduct(input);
    const saved = (await product(id))?.offers[0];
    assert.equal(saved?.price,100000);
    assert.equal(saved?.salePrice,75000);
    assert.deepEqual(await cartAvailability([offer.id]),[{ id:offer.id,available:2,price:75000 }]);
    const shown = await quote(lines,customer.province,customer.city);
    assert.equal(shown.items[0].price,75000);
    assert.equal(shown.subtotal,75000);
    const result = await createOrder({ lines,customer,shown,attempt:randomUUID(),mode:"simulator" });
    assert.ok(result.order);
    assert.equal(result.order.amount,800000);
    await saveProduct({ ...input,offers:[{ ...offer,salePrice:null }] });
    assert.equal((await product(id))?.offers[0].salePrice,null);
    assert.equal((await cartAvailability([offer.id]))[0].price,100000);
    assert.equal((await order(result.order.id))?.quote.items[0].price,75000);
  } finally {
    await db().query("DELETE FROM shipping WHERE id=$1",[shipping.id]);
  }
});

test("صفحه‌بندی کالا پس از اعمال فیلترها و اولویت موجودی انجام می‌شود", async () => {
  const category = randomUUID();
  await db().query("INSERT INTO categories (id,name) VALUES ($1,$2)",[category,"دستهٔ صفحه‌بندی"]);
  const result = await db().query<{ id: string }>(`
    INSERT INTO products (id,title,description,category_id,kind,status,image,attributes,updated)
    SELECT $1 || '-' || n, CASE WHEN n>16 THEN 'فهرست کامل' WHEN n=15 THEN 'عنوان دیگر' ELSE 'كالای صفحه‌بندی' END,
      '', CASE WHEN n=16 THEN NULL ELSE $1 END, 'simple',
      CASE WHEN n=14 THEN 'draft' ELSE 'published' END, '', '[]', n
    FROM generate_series(1,75) AS series(n)
    RETURNING id`,[category]);
  try {
    await db().query(`INSERT INTO offers (id,product_id,options,combination,price,stock,weight,sku,image,active,archived)
      SELECT $1 || '-offer-' || n, $1 || '-' || n, '{}', '', 100000,
        CASE WHEN n=13 THEN 0 ELSE 1 END, 150, $1 || '-sku-' || n, '',
        CASE WHEN n=12 THEN 0 ELSE 1 END, CASE WHEN n=11 THEN 1 ELSE 0 END
      FROM generate_series(1,13) AS series(n) WHERE n IN (1,11,12,13)`,[category]);
    const first = await productPage(1,true,category,"کالای");
    const second = await productPage(2,true,category,"کالای");
    assert.equal(first.nextPages,1);
    assert.deepEqual(first.items.map(item => item.id),[1,13,12,11,10,9,8,7,6,5,4,3].map(n => `${category}-${n}`));
    assert.deepEqual(second.items.map(item => item.id),[`${category}-2`]);
    assert.equal(second.nextPages,0);
    assert.deepEqual(await productPage(3,true,category,"کالای"),{ items:[],nextPages:0 });
    assert.equal((await productPage(1,false,category,"کالای")).items[0].status,"draft");
    const published = await productPage(1,false,category,"کالای","published");
    assert.equal(published.nextPages,1);
    assert.deepEqual(published.items.map(item => item.id),
      [13,12,11,10,9,8,7,6,5,4,3,2].map(n => `${category}-${n}`));
    const drafts = await productPage(1,false,category,"کالای","draft");
    assert.equal(drafts.nextPages,0);
    assert.deepEqual(drafts.items.map(item => item.id),[`${category}-14`]);
    assert.deepEqual(await productPage(1,false,category,"عنوان دیگر","draft"),{ items:[],nextPages:0 });
    const pages = await Promise.all([1,2,3,4,5].map(page => productPage(page,true,category,"فهرست کامل")));
    assert.deepEqual(pages.map(page => page.nextPages),[3,3,2,1,0]);
    assert.deepEqual(pages.map(page => page.items.length),[12,12,12,12,11]);
  } finally {
    await db().query("DELETE FROM offers WHERE product_id=ANY($1::text[])",[result.rows.map(row => row.id)]);
    await db().query("DELETE FROM products WHERE id=ANY($1::text[])",[result.rows.map(row => row.id)]);
    await db().query("DELETE FROM categories WHERE id=$1",[category]);
  }
});

test("دسته‌ها در چند سطح ساخته و جابه‌جا می‌شوند و کالاهای زیردسته در دستهٔ والد دیده می‌شوند", async () => {
  const names = ["دستهٔ درختی", "شاخهٔ میانی", "زیردستهٔ نهایی", "شاخهٔ مستقل"];
  const ids: string[] = [];
  const productId = randomUUID();
  async function create(name: string, parentId?: string) {
    await saveCategory("",name,parentId);
    const category = (await categories()).find(group => group.name === name)!;
    ids.push(category.id);
    return category;
  }
  try {
    const root = await create(names[0]);
    const branch = await create(names[1],root.id);
    const leaf = await create(names[2],branch.id);
    const other = await create(names[3]);
    const groups = await categories();
    assert.equal(root.parentId,null);
    assert.equal(categoryTree(groups).find(group => group.id === root.id)?.children[0].children[0].id,leaf.id);
    assert.deepEqual(categoryPath(groups,leaf.id).map(group => group.id),[root.id,branch.id,leaf.id]);
    assert.equal(categoryOptions(groups,branch.id).some(option => option.id === leaf.id),false);
    await assert.rejects(() => saveCategory(root.id,root.name,leaf.id),/بیرون این شاخه/);
    await assert.rejects(() => saveCategory(root.id,root.name,root.id),/بیرون این شاخه/);
    await assert.rejects(() => saveCategory("","دسته با والد نامعتبر",randomUUID()),/دستهٔ والد پیدا نشد/);
    await db().query(`INSERT INTO products (id,title,description,category_id,kind,status,image,attributes,updated)
      VALUES ($1,'کالای درختی','',$2,'simple','published','','[]',0)`,[productId,leaf.id]);
    assert.deepEqual((await productPage(1,true,root.id)).items.map(item => item.id),[productId]);
    assert.equal((await productPage(1,true,other.id)).items.length,0);
    await saveCategory(branch.id,branch.name,other.id);
    assert.equal((await productPage(1,true,root.id)).items.length,0);
    assert.deepEqual((await productPage(1,true,other.id)).items.map(item => item.id),[productId]);
    await saveCategory(branch.id,branch.name,"");
    assert.equal((await categories()).find(group => group.id === branch.id)?.parentId,null);
  } finally {
    await db().query("DELETE FROM products WHERE id=$1",[productId]);
    await db().query("DELETE FROM categories WHERE id=ANY($1::text[])",[ids]);
  }
});

test("قوانین ارسال هم‌زمان و مرزهای بازه", async () => {
  await saveCategory("","دیجیتال");
  await saveCategory("","پوشاک");
  const groups = await categories();
  const digital = groups.find((item) => item.name === "دیجیتال")!;
  const clothing = groups.find((item) => item.name === "پوشاک")!;
  const a = await inventory(2,digital.id);
  const b = await inventory(2,clothing.id);
  await assert.rejects(() => quote(a.lines,"یزد"),/روش ارسال/);
  await saveRule(baseRule);
  await saveRule({ ...baseRule,name:"ارسال سفارشی",fee:5000,priority:10,provinces:["تهران"],categories:[digital.id],
    minQuantity:2,maxQuantity:2,minWeight:300,maxWeight:300,minSubtotal:200000,maxSubtotal:200000 });
  await saveRule({ ...baseRule,name:"تهران",fee:15000,priority:20,provinces:["تهران"] });
  const lines = [...a.lines,...b.lines];
  const matching = await quote(lines,"تهران");
  assert.equal(matching.shipping,5000);
  assert.equal(matching.total,205000);
  assert.equal((await quote(b.lines,"تهران")).shipping,15000);
  assert.equal((await quote(lines,"یزد")).shipping,20000);
  assert.deepEqual((await rules()).map((item) => item.priority),[10,20,100]);
});

test("تعرفهٔ شهر بر تعرفهٔ استان و تعرفهٔ سراسری مقدم است", async () => {
  const id = randomUUID();
  const item = await inventory();
  const regionalRule = { ...baseRule,id,fee:7500,priority:200,provinces:["البرز"] };
  await assert.rejects(() => saveRule({ ...regionalRule,cities:[{ province:"تهران",city:"کرج" }] }),/استان و شهر/);
  await saveRule({ ...regionalRule,cities:[{ province:"تهران",city:"تهران" }] });
  try {
    const cityQuote = await quote(item.lines,"تهران","تهران");
    const otherCityQuote = await quote(item.lines,"تهران","ورامین");
    assert.equal(cityQuote.shipping,7500);
    assert.equal(otherCityQuote.shipping,15000);
    assert.equal((await quote(item.lines,"البرز","کرج")).shipping,7500);
    const result = await createOrder({ lines:item.lines,customer,shown:otherCityQuote,attempt:randomUUID(),mode:"sandbox" });
    assert.equal(result.changed?.shipping,cityQuote.shipping);
    const saved = (await rules()).find(rule => rule.id === id)!;
    assert.deepEqual(saved.provinces,["البرز"]);
    await db().query("UPDATE shipping SET config=$1 WHERE id=$2",[JSON.stringify({ ...saved,provinces:["تهران"] }),id]);
    assert.deepEqual((await rules()).find(rule => rule.id === id)?.provinces,[]);
    assert.equal((await quote(item.lines,"تهران","ورامین")).shipping,15000);
    assert.equal((await quote(item.lines,"البرز","کرج")).shipping,20000);
  } finally {
    await db().query("DELETE FROM shipping WHERE id=$1",[id]);
  }
});

test("کد پیشنهادی هشت رقمی هنگام ذخیرهٔ فرم ثبت می‌شود", async () => {
  const code = await suggestDiscountCode();
  assert.match(code, /^[1-9]\d{7}$/);
  const discount = { code, pricing: { kind: "percent", value: 10 }, active: true };
  await saveDiscount(discount, false);
  await assert.rejects(() => saveDiscount(discount, false), /قبلاً ثبت شده/);
});

test("کد تخفیف در ثبت سفارش دوباره بررسی می‌شود و مبلغ آن در سفارش می‌ماند", async () => {
  const { lines } = await inventory();
  const code = "CHECKOUT_10";
  const discount = { code, pricing: { kind: "percent", value: 10 }, active: true };
  await saveDiscount(discount, false);
  await assert.rejects(() => saveDiscount({ ...discount, code: code.toLowerCase() }, false), /قبلاً ثبت شده/);

  const initial = await quote(lines, customer.province, customer.city, undefined, " checkout_10 ");
  assert.deepEqual(initial.discount, { code, amount: 10000 });
  assert.equal(initial.total, initial.subtotal + initial.shipping - 10000);
  const attempt = { lines, customer, discountCode: code, attempt: randomUUID(), mode: "simulator" as const };
  await saveDiscount({ ...discount, pricing: { kind: "fixed", value: 25000 } }, true);
  const changed = await createOrder({ ...attempt, shown: initial });
  assert.deepEqual(changed.changed?.discount, { code, amount: 25000 });
  assert.ok(changed.changed);

  const placed = await createOrder({ ...attempt, shown: changed.changed });
  assert.ok(placed.order);
  assert.equal(placed.order.amount, changed.changed.total * 10);
  await saveDiscount({ ...discount, active: false }, true);
  assert.deepEqual((await order(placed.order.id))?.quote.discount, { code, amount: 25000 });
  const retried = await createOrder({ ...attempt, shown: changed.changed });
  assert.equal(retried.order?.id, placed.order.id);
  const other = await inventory();
  await assert.rejects(() => createOrder({ ...attempt, lines: other.lines, attempt: randomUUID(), shown: initial }), /غیرفعال/);
});

test("تخفیف ثابت حداکثر به اندازهٔ جمع کالاهاست و سفارش صفر تومانی موجودی را کم می‌کند", async () => {
  const id = randomUUID();
  const { lines, offer } = await inventory(2);
  await saveRule({ ...baseRule, id, fee: 0, priority: 0, provinces: ["تهران"] });
  try {
    const code = "FREE_CHECKOUT";
    await saveDiscount({ code, pricing: { kind: "fixed", value: 150000 }, active: true }, false);
    const shown = await quote(lines, customer.province, customer.city, undefined, code);
    assert.equal(shown.discount?.amount, shown.subtotal);
    assert.equal(shown.total, 0);
    const input = { lines, customer, shown, discountCode: code, attempt: randomUUID(), mode: "simulator" as const };
    const result = await createOrder(input);
    assert.equal(result.order?.status, "paid");
    assert.equal(result.order?.authority, null);
    assert.equal((await createOrder(input)).order?.id, result.order?.id);
    const { rows: [stock] } = await db().query("SELECT stock FROM offers WHERE id=$1", [offer.id]);
    assert.deepEqual(stock, { stock: 1 });
  } finally {
    await db().query("DELETE FROM shipping WHERE id=$1", [id]);
  }
});

test("حداقل جمع کالاها و سقف تخفیف درصدی هنگام محاسبه و ثبت سفارش اعمال می‌شوند", async () => {
  const { lines } = await inventory(3);
  const code = "DISCOUNT_LIMITS";
  const discount = { code, pricing: { kind: "percent", value: 20 }, active: true, minSubtotal: 200000, maxDiscount: 50000 };
  const getQuote = (quantity: number) => quote([{ ...lines[0], quantity }], customer.province, customer.city, undefined, code);
  await saveDiscount({ ...discount, minSubtotal: 110000 }, false);
  await assert.rejects(() => getQuote(1), /جمع کالاهای سبد باید حداقل/);
  await saveDiscount(discount, true);
  assert.equal((await getQuote(2)).discount?.amount, 40000);
  const shown = await getQuote(3);
  assert.equal(shown.discount?.amount, 50000);

  const input = { lines: [{ ...lines[0], quantity: 3 }], customer, shown, discountCode: code,
    attempt: randomUUID(), mode: "simulator" as const };
  await saveDiscount({ ...discount, maxDiscount: 30000 }, true);
  const changed = await createOrder(input);
  assert.equal(changed.changed?.discount?.amount, 30000);
  assert.equal(changed.changed?.total, shown.total + 20000);

  await saveDiscount({ ...discount, pricing: { kind: "fixed", value: 60000 }, minSubtotal: 310000 }, true);
  await assert.rejects(() => createOrder(input), /جمع کالاهای سبد باید حداقل/);
  await saveDiscount({ ...discount, pricing: { kind: "fixed", value: 60000 } }, true);
  assert.equal((await getQuote(3)).discount?.amount, 60000);
});

test("کالاهای پیش‌نویس و ترکیب‌های غیرفعال در خرید در دسترس نیستند", async () => {
  const a = await inventory();
  const item = (await product(a.id))!;
  await saveProduct({ ...item,status:"draft" });
  assert.equal(await product(a.id,true),undefined);
  await assert.rejects(() => quote(a.lines,"تهران"),/موجودی/);
  const attributes = [{ id:"size",name:"اندازه",values:[{ id:"s",name:"کوچک" },{ id:"l",name:"بزرگ" }] }];
  const active = { ...baseOffer,id:randomUUID(),sku:randomUUID(),options:{size:"s"} };
  const inactive = { ...baseOffer,id:randomUUID(),sku:randomUUID(),options:{size:"l"},active:false,price:0 };
  const input = { ...baseProduct,kind:"variable",categoryId:"",attributes,offers:[active,inactive] };
  const id = await saveProduct(input);
  await assert.rejects(() => saveProduct({ ...input,id,offers:[active,{ ...inactive,options:{size:"s"} }] }),/یکتا/);
  assert.equal((await product(id))!.offers.length,2);
  await assert.rejects(() => quote([{ id:inactive.id,quantity:1 }],"تهران"),/موجودی/);
});

test("گالری مرتب ذخیره می‌شود و فرم قدیمی آن را پاک نمی‌کند", async () => {
  const entry = await inventory();
  const saved = (await product(entry.id))!;
  assert.deepEqual(saved.gallery,[]);
  const media = [
    { kind:"video",url:"/demo/example.mp4" },
    { kind:"image",url:"/demo/example.jpg" },
  ];
  await saveProduct({ ...saved,gallery:media });
  const updated = (await product(entry.id,true))!;
  assert.deepEqual(updated.gallery,media);
  assert.equal(updated.image,"/demo/example.jpg");
  const { gallery: _, ...legacy } = updated;
  await saveProduct({ ...legacy,title:"عنوان تازه" });
  assert.deepEqual((await product(entry.id))!.gallery,media);
  await assert.rejects(() => saveProduct({ ...legacy,gallery:[{ kind:"image",url:"/demo/example.mp4" }] }));
});

test("تأیید مبلغ جدید و کسر موجودی فقط یک بار پس از پرداخت", async () => {
  const a = await inventory();
  const shown = await quote(a.lines,"تهران");
  const attempt = randomUUID();
  const input = { lines:a.lines,customer,shown,attempt,mode:"simulator" as const };
  const stale = await createOrder({ ...input,shown:{ ...shown,total:shown.total-1 } });
  assert.equal(stale.changed?.total,shown.total);
  const placed = await createOrder(input);
  assert.ok(placed.order);
  assert.equal(placed.order.amount,shown.total*10);
  assert.equal((await createOrder(input)).order?.id,placed.order.id);
  assert.equal((await product(a.id))!.offers[0].stock,1);
  const pending = await initiate(placed.order);
  assert.equal((await verify(pending,"OK")).status,"paid");
  assert.equal((await verify(pending,"OK")).status,"paid");
  assert.equal((await verify(pending,"NOK")).status,"paid");
  assert.equal(await cancelOrder(pending.id), false);
  await assert.rejects(() => createOrder({ ...input,attempt:randomUUID() }),/موجودی/);
  assert.equal((await product(a.id))!.offers[0].stock,0);
});

test("دو تراکنش هم‌زمان برای آخرین واحد رقابت می‌کنند", async () => {
  const item = await inventory();
  const shown = await quote(item.lines,"تهران");
  const input = { lines:item.lines,customer,shown,mode:"simulator" as const };
  const created = await Promise.all([randomUUID(),randomUUID()].map(attempt => createOrder({ ...input,attempt })));
  assert.equal((await product(item.id))!.offers[0].stock,1);
  const payments = await Promise.all(created.map(result => initiate(result.order!)));
  const paid = await Promise.all(payments.map(payment => verify(payment,"OK")));
  assert.deepEqual(paid.map(payment => payment.status), ["paid","paid"]);
  assert.equal(paid.filter(payment => payment.message?.includes("کمبود")).length,1);
  assert.equal((await product(item.id))!.offers[0].stock,0);

  const concurrent = await inventory();
  const attempt = randomUUID();
  const duplicate = { ...input,lines:concurrent.lines,attempt };
  const [first,second] = await Promise.all([createOrder(duplicate),createOrder(duplicate)]);
  assert.ok(first.order);
  assert.equal(first.order.id,second.order?.id);
});

test("قطع ارتباط درگاه و حفظ موجودی پس از لغو قطعی", async (context) => {
  const a = await inventory();
  const shown = await quote(a.lines,"تهران");
  const placed = (await createOrder({ lines:a.lines,customer,shown,attempt:randomUUID(),mode:"sandbox" })).order!;
  let stage = 0;
  context.mock.method(globalThis,"fetch",async (_url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    assert.equal(payload.amount,shown.total*10);
    stage++;
    if (stage === 1) throw new Error("timeout");
    if (stage === 2) return Response.json({ data:{ code:100,authority:"sample-authority" } });
    assert.equal(payload.authority,"sample-authority");
    if (stage === 3) throw new Error("timeout");
    return Response.json({ errors:{ code:-51 } });
  });
  assert.equal((await initiate(placed)).status,"review");
  const pending = await recheck((await order(placed.id))!);
  assert.equal(pending.authority,"sample-authority");
  assert.equal((await verify(pending,"OK")).status,"review");
  const canceled = await verify((await order(placed.id))!,"NOK");
  assert.equal(canceled.status,"canceled");
  assert.equal(canceled.fulfillment_status,"canceled");
  assert.equal((await resumePayment(canceled)).authority,pending.authority);
  assert.equal((await verify(pending,"OK")).status,"canceled");
  assert.equal((await product(a.id))!.offers[0].stock,1);

  await db().query("UPDATE orders SET fulfillment_status='awaiting_confirmation' WHERE id=$1",[placed.id]);
  await db().query("DELETE FROM schema_migrations WHERE version=14");
  await migrate();
  assert.equal((await order(placed.id))!.fulfillment_status,"canceled");
});

test("زرین‌پال پس از غیرفعال‌شدن تراکنش قبلی را با شناسهٔ اولیه تأیید می‌کند", async (context) => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://shop.example";
  context.after(async () => {
    process.env.APP_URL = originalAppUrl;
    await db().query("DELETE FROM store_settings WHERE key = 'integration_zarinpal_enabled'");
  });

  const merchant = randomUUID();
  assert.equal(await isZarinpalEnabled(), true);
  await saveCredential("zarinpal", merchant);
  const { lines } = await inventory();
  const shown = await quote(lines, "تهران");
  const placed = (await createOrder({ lines, customer, shown, attempt: randomUUID(), mode: "live" })).order!;
  const sent: string[] = [];
  const gatewayStarted = Promise.withResolvers<void>();
  const gatewayResponse = Promise.withResolvers<Response>();
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    sent.push(payload.merchant_id);
    if (url.endsWith("/request.json")) return Response.json({ data: { code: 100, authority: "merchant-rotation-test" } });
    gatewayStarted.resolve();
    return gatewayResponse.promise;
  });

  const pending = await initiate(placed);
  assert.equal(pending.authority, "merchant-rotation-test");
  const replacement = randomUUID();
  await saveZarinpalSettings(true, replacement);
  await saveZarinpalSettings(false);
  assert.equal(await isZarinpalEnabled(), false);
  assert.equal(await readCredential("zarinpal"), replacement);
  const newCheckout = { lines, customer, shown, attempt: randomUUID(), provider: "zarinpal" };
  assert.deepEqual(await checkout(newCheckout), { error: "درگاه زرین‌پال غیرفعال است. روش پرداخت دیگری انتخاب کنید." });
  const unstarted = (await createOrder({ ...newCheckout, provider: "zarinpal", mode: "live" })).order!;
  assert.equal((await initiate(unstarted)).status, "failed");
  assert.equal((await order(unstarted.id))?.authority, null);
  const verified = verify(pending, "OK");
  await gatewayStarted.promise;
  const canceled = cancelOrder(pending.id, "customer");
  gatewayResponse.resolve(Response.json({ data: { code: 100, ref_id: 12345 } }));
  assert.equal((await verified).status, "paid");
  assert.equal(await canceled, false);
  assert.deepEqual(sent, [merchant, merchant]);
  await saveZarinpalSettings(true);
  assert.equal(await isZarinpalEnabled(), true);
  assert.equal(await readCredential("zarinpal"), replacement);
});

test("دیجی‌پی مبلغ و شناسه را بررسی می‌کند و فقط یک بار موجودی را کم می‌کند", async t => {
  const previousUrl = process.env.APP_URL;
  const previousDir = process.env.UNISHOP_DATA_DIR;
  const directory = await mkdtemp(join(tmpdir(), "unishop-digipay-"));
  process.env.APP_URL = "https://shop.example";
  process.env.UNISHOP_DATA_DIR = directory;
  t.after(async () => {
    process.env.APP_URL = previousUrl;
    if (previousDir === undefined) delete process.env.UNISHOP_DATA_DIR;
    else process.env.UNISHOP_DATA_DIR = previousDir;
    await rm(directory, { recursive: true, force: true });
  });
  const credentials = { clientId: "example", clientSecret: "example", username: "example", password: "example" };
  await saveCredential("digipay", JSON.stringify({ ...credentials, enabled: false }));
  assert.equal(await digipayStatus(), "disabled");
  await saveCredential("digipay", JSON.stringify({ ...credentials, enabled: true }));
  process.env.APP_URL = "http://127.0.0.1:3000";
  assert.equal(await digipayStatus(), "requires_https");
  process.env.APP_URL = "https://shop.example";
  assert.equal(await digipayStatus(), "ready");
  const { id, lines } = await inventory();
  const shown = await quote(lines, customer.province);
  const item = (await createOrder({
    customer, lines, shown, attempt: randomUUID(), mode: "live", provider: "digipay",
  })).order!;
  const trackingCode = "12345678912345678912345";
  const calls = t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    if (url.pathname.endsWith("/oauth/token")) return Response.json({ access_token: "example" });
    const body = JSON.parse(String(init.body));
    assert.equal(body.providerId, item.id);
    if (url.pathname.endsWith("/tickets/business")) {
      assert.equal(body.amount, item.amount);
      assert.equal(new URL(body.callbackUrl).pathname, "/payment/digipay/return");
      return Response.json({ result: { status: 0 }, ticket: "v2:example", redirectUrl: "https://www.mydigipay.com/web-pay/tgs/v2:example" });
    }
    assert.equal(url.searchParams.get("type"), "13");
    assert.equal(body.trackingCode, trackingCode);
    return Response.json({ result: { status: 0 }, paymentGateway: 10, providerId: item.id, trackingCode, amount: item.amount });
  });
  const pending = await initiate(item);
  assert.equal((await product(id))?.offers[0].stock, 1);
  assert.equal(pending.authority, "v2:example");
  const unpaid = (await createOrder({
    customer, lines, shown, attempt: randomUUID(), mode: "live", provider: "digipay",
  })).order!;
  await db().query("UPDATE orders SET authority='v2:failed' WHERE id=$1", [unpaid.id]);
  const failed = await receiveDigipay((await order(unpaid.id))!, {
    result: "FAILURE", providerId: unpaid.id, amount: unpaid.amount, type: 13,
  });
  assert.equal(failed.status, "failed");
  assert.equal(await cancelOrder(failed.id, "customer"), true);
  assert.equal((await product(id))?.offers[0].stock, 1);
  const callback = { result: "SUCCESS", providerId: item.id, trackingCode, amount: item.amount, type: 13 };
  assert.equal((await receiveDigipay(pending, { ...callback, amount: 1 })).status, "pending");
  assert.equal(calls.mock.callCount(), 2);
  const results = await Promise.all([receiveDigipay(pending, callback), receiveDigipay(pending, callback)]);
  assert.deepEqual(results.map(result => result.status), ["paid", "paid"]);
  assert.equal((await order(item.id))?.reference, trackingCode);
  assert.equal((await product(id))?.offers[0].stock, 0);
});

test("ترب‌پی پس از قطع ارتباط در تسویه، پرداخت را با استعلام و فقط یک بار ثبت می‌کند", async t => {
  const previousUrl = process.env.APP_URL;
  const previousDir = process.env.UNISHOP_DATA_DIR;
  const directory = await mkdtemp(join(tmpdir(), "unishop-torobpay-"));
  process.env.UNISHOP_DATA_DIR = directory;
  t.after(async () => {
    process.env.APP_URL = previousUrl;
    if (previousDir === undefined) delete process.env.UNISHOP_DATA_DIR;
    else process.env.UNISHOP_DATA_DIR = previousDir;
    await rm(directory, { recursive: true, force: true });
  });
  await saveCredential("torobpay", JSON.stringify({
    clientId: "example", clientSecret: "example", username: "example", password: "example", enabled: true,
  }));
  assert.equal(await torobpayStatus(), "requires_https");
  process.env.APP_URL = "https://shop.example";
  assert.equal(await torobpayStatus(), "ready");
  const { id, lines } = await inventory();
  const shown = await quote(lines, customer.province);
  const item = (await createOrder({ customer, lines, shown, attempt: randomUUID(), mode: "live", provider: "torobpay" })).order!;
  const ticket = "example-torobpay";
  let gatewayStatus = "PENDING";
  let statusAmount = item.amount;
  let settleCalls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(url.origin, "https://cpg.torobpay.com");
    if (url.pathname === "/api/online/v1/oauth/token") {
      assert.equal(new URLSearchParams(String(init.body)).get("scope"), "online-merchant");
      return Response.json({ access_token: "example" });
    }
    if (url.pathname.endsWith("/status")) {
      assert.equal(url.searchParams.get("paymentToken"), ticket);
      return Response.json({ successful: true, response: {
        status: gatewayStatus, amount: statusAmount, transactionId: item.id, referenceNumber: "example-reference",
      } });
    }
    const body = JSON.parse(String(init.body));
    if (url.pathname.endsWith("/token")) {
      assert.equal(body.amount, item.amount);
      assert.equal(body.cartList[0].cartItems[0].amount, item.quote.items[0].price * 10);
      assert.equal(body.transactionId, item.id);
      assert.equal(new URL(body.returnURL).pathname, "/payment/torobpay/return");
      return Response.json({ successful: true, response: {
        amount: item.amount, paymentToken: ticket, paymentPageUrl: "https://payment.torobpay.com/example",
      } });
    }
    assert.equal(body.paymentToken, ticket);
    if (url.pathname.endsWith("/verify")) return Response.json({ successful: true });
    assert.ok(url.pathname.endsWith("/settle"));
    settleCalls++;
    gatewayStatus = "SETTLE";
    throw new Error("Connection interrupted");
  });
  const pending = await initiate(item);
  assert.equal(pending.authority, ticket);
  assert.equal(await cancelOrder(item.id), false);
  assert.equal((await verify(pending, "OK")).status, "review");
  assert.equal((await product(id))?.offers[0].stock, 1);
  statusAmount++;
  assert.equal((await recheck(pending)).status, "review");
  statusAmount = item.amount;
  const results = await Promise.all([recheck(pending), recheck(pending)]);
  assert.deepEqual(results.map(result => result.status), ["paid", "paid"]);
  assert.equal((await order(item.id))?.reference, "example-reference");
  assert.equal(settleCalls, 1);
  assert.equal((await product(id))?.offers[0].stock, 0);
});

test("تأیید پرداخت زیبال به پاسخ درگاه و تطبیق مبلغ و سفارش وابسته است", async context => {
  const directory = await mkdtemp(join(tmpdir(), "unishop-zibal-"));
  const { APP_URL, UNISHOP_DATA_DIR } = process.env;
  process.env.UNISHOP_DATA_DIR = directory;
  context.after(async () => {
    process.env.APP_URL = APP_URL;
    if (UNISHOP_DATA_DIR === undefined) delete process.env.UNISHOP_DATA_DIR;
    else process.env.UNISHOP_DATA_DIR = UNISHOP_DATA_DIR;
    await rm(directory, { recursive: true, force: true });
  });

  const merchant = `merchant-${randomUUID()}`;
  assert.equal(zibalMerchant.safeParse("zibal").success, false);
  assert.equal(await zibalStatus(), "disabled");
  await saveCredential("zibal", JSON.stringify({ merchant, enabled: true }));
  assert.equal(await zibalStatus(), "requires_https");
  process.env.APP_URL = "https://shop.example";
  assert.equal(await zibalStatus(), "ready");

  const { id, lines } = await inventory(2);
  const shown = await quote(lines, customer.province);
  const placed = (await createOrder({ lines, customer, shown, attempt: randomUUID(), mode: "live", provider: "zibal" })).order!;
  const trackId = 15966442233311;
  let callback!: URL;
  let verifyResult = 202;
  let inquiryStatus = -1;
  let amount = placed.amount;
  let orderId = placed.id;
  const reference = "012345678901";
  const api = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.merchant, merchant);
    if (url === "https://gateway.zibal.ir/v1/request") {
      assert.equal(body.amount, shown.total * 10);
      assert.equal(body.orderId, placed.id);
      callback = new URL(body.callbackUrl);
      assert.equal(callback.pathname, "/payment/zibal/return");
      assert.notEqual(callback.searchParams.get("token"), placed.secret);
      return Response.json({ result: 100, trackId });
    }
    assert.equal(body.trackId, trackId);
    if (url === "https://gateway.zibal.ir/v1/verify") {
      if (verifyResult === 100) return Response.json({ result: 100, status: 1, amount, orderId, refNumber: 12345 });
      return Response.json({ result: verifyResult }, { status: verifyResult === 201 ? 400 : 200 });
    }
    assert.equal(url, "https://gateway.zibal.ir/v1/inquiry");
    return Response.json({ result: 100, status: inquiryStatus, amount, orderId, refNumber: reference });
  });

  const pending = await initiate(placed);
  assert.equal(gatewayLink(pending), `https://gateway.zibal.ir/start/${trackId}`);
  assert.ok(pending.merchant_id);
  assert.equal(pending.merchant_id.includes(merchant), false);
  assert.equal(await cancelOrder(pending.id), false);

  callback.searchParams.set("trackId", "999");
  assert.equal((await returnFromZibal(new Request(callback))).status, 404);
  assert.equal(api.mock.callCount(), 1);
  callback.searchParams.set("trackId", String(trackId));
  callback.searchParams.set("orderId", placed.id);
  callback.searchParams.set("success", "1");
  const receive = () => returnFromZibal(new Request(callback));
  // An old transaction remains verifiable with its original merchant after rotation or disabling.
  await saveCredential("zibal", JSON.stringify({ merchant: `${merchant}-new`, enabled: false }));
  assert.equal((await receive()).status, 303);
  assert.equal((await order(placed.id))?.status, "pending");

  verifyResult = 100;
  amount++;
  assert.equal((await recheck(pending)).status, "review");
  amount = placed.amount;
  orderId = randomUUID();
  assert.equal((await verify(pending)).status, "review");
  assert.equal((await product(id))?.offers[0].stock, 2);

  verifyResult = 201;
  inquiryStatus = 1;
  orderId = placed.id;
  const calls = api.mock.callCount();
  for (const result of await Promise.all([receive(), receive()])) {
    assert.equal(result.status, 303);
    assert.equal(result.headers.get("location"), `/orders/${placed.id}?token=${placed.secret}`);
  }
  assert.equal(api.mock.callCount() - calls, 2);
  assert.equal((await order(placed.id))?.status, "paid");
  assert.equal((await order(placed.id))?.reference, reference);
  assert.equal((await product(id))?.offers[0].stock, 1);
});

test("استعلام پرداخت واقعی و لغو سفارش پس از پاسخ درگاه", async (context) => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://shop.example";
  context.after(() => { process.env.APP_URL = originalAppUrl; });

  const merchant = randomUUID();
  await saveCredential("zarinpal", merchant);
  const { id, lines } = await inventory();
  const shown = await quote(lines, customer.province);
  const placed = (await createOrder({ lines, customer, shown, attempt: randomUUID(), mode: "live" })).order!;
  let gatewayStatus = "IN_BANK";
  const fetchPayment = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    if (url.endsWith("/request.json")) return Response.json({ data: { code: 100, authority: "inquiry-test" } });
    assert.equal(url, "https://payment.zarinpal.com/pg/v4/payment/inquiry.json");
    assert.deepEqual(payload, { merchant_id: merchant, authority: "inquiry-test" });
    return Response.json({ data: { code: 100, status: gatewayStatus } });
  });

  const pending = await initiate(placed);
  const inBank = await recheck(pending);
  assert.equal(inBank.status, "review");
  assert.equal((await product(id))!.offers[0].stock, 1);

  gatewayStatus = "FAILED";
  const results = await Promise.all([recheck(inBank), recheck(inBank)]);
  assert.deepEqual(results.map(item => item.status), ["failed", "failed"]);
  assert.equal(fetchPayment.mock.callCount(), 4);

  assert.equal(await cancelOrder(pending.id), true);
  assert.equal((await order(pending.id))!.fulfillment_status, "canceled");
  assert.equal((await product(id))!.offers[0].stock, 1);
});

test("سفارش و آدرس فقط برای حساب مالک نمایش داده می‌شوند", async () => {
  const buyer = randomUUID(), recipient = randomUUID();
  const savedRecipient = { ...customer, address: "آدرس ذخیره‌شدهٔ دیگر" };
  await db().query("INSERT INTO customers(id,mobile) VALUES ($1,$2),($3,$4)", [buyer,"09122222222",recipient,customer.mobile]);
  await db().query("INSERT INTO customer_addresses(id,customer_id,recipient) VALUES ($1,$2,$3)", [randomUUID(),buyer,savedRecipient]);
  const { lines } = await inventory(2);
  const input = { lines, customer, shown: await quote(lines,customer.province), attempt: randomUUID(), mode: "sandbox" as const };
  const placed = await createOrder({ ...input, customerId: buyer });
  await createOrder({ ...input, attempt: randomUUID() });
  assert.deepEqual((await customerOrders(buyer)).map(({id, recipient}) => ({id, recipient})),
    [{id: placed.order!.id, recipient: customer}]);
  assert.deepEqual(await customerOrders(recipient), []);
  assert.deepEqual((await addresses(buyer))[0].recipient, savedRecipient);
  assert.deepEqual(await addresses(recipient), []);
  await assert.rejects(() => createOrder({ ...input, customerId: recipient }));
});

test("پرداخت مجدد پس از خطای پرداخت و بازگشت دیرهنگام پرداخت قبلی", async () => {
  const a = await inventory();
  const shown = await quote(a.lines, customer.province);
  const placed = await createOrder({ lines: a.lines, customer, shown, attempt: randomUUID(), mode: "simulator" });
  const first = await initiate(placed.order!);
  const failed = await settle(first.id, "failed", "پرداخت تکمیل نشد.", null, first);
  await Promise.all([resumePayment(failed), resumePayment(failed)]);
  const next = (await order(first.id))!;
  assert.ok(next.authority);
  assert.notEqual(next.authority, first.authority);
  assert.equal((await verify(first, "OK")).status, "pending");
  const paid = await verify(next, "OK");
  assert.equal((await resumePayment(paid)).status, "paid");
  assert.equal((await product(a.id))!.offers[0].stock, 0);
});

test("لغو سفارش در انتظار بررسی موجودی را تغییر نمی‌دهد و پرداخت دوباره فعال نمی‌شود", async () => {
  const item = await inventory();
  const shown = await quote(item.lines, customer.province);
  const placed = await createOrder({ lines: item.lines, customer, shown, attempt: randomUUID(), mode: "simulator" });
  const pending = await initiate(placed.order!);
  const review = await verify(pending);
  assert.equal(review.status, "review");

  assert.deepEqual(await Promise.all([cancelOrder(review.id, "customer"), cancelOrder(review.id, "customer")]), [true, true]);
  const canceled = (await order(review.id))!;
  assert.equal(canceled.fulfillment_status, "canceled");
  assert.equal(canceled.message, "سفارش توسط مشتری لغو شد.");
  assert.equal((await verify(review, "OK")).status, "canceled");
  assert.equal((await resumePayment(canceled)).status, "canceled");
  const { stock } = (await product(item.id))!.offers[0];
  assert.deepEqual({ stock }, { stock: 1 });
});
import { dispatchTorobBatch } from "../lib/torob-worker";
import { torobProducts, torobRequest } from "../lib/torob";
import { pendingTorobOffers, saveTorobSettings } from "../lib/torob-settings";

test("تغییر هم‌زمان موجودی هنگام ارسال به ترب در صف می‌ماند",async t => {
  const { id,offer } = await inventory();
  const input = { ...baseProduct,id,categoryId:"",offers:[{ ...offer,salePrice:75000 }] };
  await saveProduct(input);
  const lookup = { page_uniques:[offer.id] };
  assert.deepEqual((await torobProducts(lookup)).products,[]);
  assert.deepEqual((await pendingTorobOffers(1)).items,[]);
  const keyDir = await mkdtemp(join(tmpdir(),"unishop-torob-"));
  const previousDir = process.env.UNISHOP_DATA_DIR;
  process.env.UNISHOP_DATA_DIR = keyDir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.UNISHOP_DATA_DIR;
    else process.env.UNISHOP_DATA_DIR = previousDir;
    await rm(keyDir,{ recursive:true,force:true });
  });
  assert.equal(await saveTorobSettings(true,"",false),false);
  assert.equal(await saveTorobSettings(true,"test",false),true);
  const { products:[first] } = await torobProducts(lookup);
  assert.equal(first.current_price,75000);
  assert.equal(first.old_price,100000);
  assert.deepEqual((await torobProducts({ page_urls:[first.page_url] })).products,[first]);
  assert.equal(torobRequest.safeParse({ sort:"product_id_desc",page:2 }).success,false);
  assert.ok((await torobProducts({ sort:"product_id_desc" })).products.length);
  assert.ok((await torobProducts({ sort:"date_updated_desc",page:1 })).products.length);
  await db().query("UPDATE torob_offers SET pending=false WHERE offer_id<>$1",[offer.id]);
  const send = t.mock.method(globalThis,"fetch",async (_url: string,init: RequestInit) => {
    assert.equal((init.headers as Record<string, string>).Authorization,"Bearer test");
    assert.deepEqual(JSON.parse(String(init.body)).items,[{ page_unique:offer.id,page_url:first.page_url }]);
    await db().query("UPDATE offers SET stock=0 WHERE id=$1",[offer.id]);
    return Response.json({ message:"success" });
  });
  await dispatchTorobBatch();
  assert.equal(send.mock.callCount(),1);
  assert.equal((await db().query("SELECT pending FROM torob_offers WHERE offer_id=$1",[offer.id])).rows[0].pending,true);
  const { products:[soldOut] } = await torobProducts(lookup);
  assert.equal(soldOut.current_price,0);
  assert.equal(soldOut.availability,false);
  await saveProduct({ ...input,status:"draft" });
  assert.deepEqual((await torobProducts(lookup)).products,[]);
  assert.equal((await pendingTorobOffers(1)).items[0].visible,false);
  send.mock.mockImplementation(async () => Response.json({ message:"success" }));
  await db().query("UPDATE torob_dispatch SET next_send=now()");
  await dispatchTorobBatch();
  assert.equal((await db().query("SELECT pending FROM torob_offers WHERE offer_id=$1",[offer.id])).rows[0].pending,false);
  assert.equal(await saveTorobSettings(false,"",false),true);
  await saveProduct(input);
  assert.deepEqual((await pendingTorobOffers(1)).items,[]);
  assert.equal(await saveTorobSettings(true,"",false),true);
  assert.ok((await pendingTorobOffers(1)).items.some(item => item.offer_id === offer.id && item.visible));
});
