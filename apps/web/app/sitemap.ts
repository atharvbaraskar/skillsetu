import type {MetadataRoute} from 'next';
import {site, paths, helpPaths, locales, href} from '../content/catalog';
export default function sitemap():MetadataRoute.Sitemap {
  return [...paths, ...helpPaths].flatMap(path=>locales.map(locale=>({url:new URL(href(locale,path),site).href,alternates:{languages:Object.fromEntries(locales.map(l=>[l,new URL(href(l,path),site).href]))}})));
}
