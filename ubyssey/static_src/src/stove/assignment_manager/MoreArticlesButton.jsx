import { useState, useEffect } from "react";

export const ORDER = {
  LAST_MODIFIED: "last-modified",
  NEXT_DEADLINE: "next-deadline",
  NEXT_PUBLISHING: "next-publishing",
  WEB_PUBLISHING: "web-publishing",
  PRINT_PUBLISHING: "print-publishing"
}

export const QUERY_TYPE = {
  AUTHOR: "article_author",
  ARTICLE_STATUS: "article_status",
  BEAT: "beat",
  HEADLINE: "headline",
  INCLUDE_PUBLISHED: "include_published",
  ORDER: "order",
  GROUPING: "grouping"
}

export const GROUPING_TYPES = {
  NONE: "none",
  WEB_PUBLISHING: "web",
  PRINT_PUBLISHING: "print",
  NEAREST_PUBLISHING: "nearest-publishing"
}

function MoreArticlesButton({addPages, currentPages, clearPages, pkInPages, query, isLoading, setLoading, deferLoading=false}) {
  const [currentPage, setCurrentPage] = useState(0);
  const [allPagesLoaded, setAllPagesLoaded] = useState(false);

  function loadPageJson(pk) {
    return fetch(loadPageUrl.replace("1918", pk), {method: "GET", headers: headers, credentials: "same-origin"}).then((response) => {
          return response.json()
        })
  }

  function fetchPageData(pages) {
        let pagePromises = []
        for (const page of pages) {
            pagePromises = [...pagePromises, loadPageJson(page.pk) ]
        }
        const chunkSize = 5;
        const chunkPromises = [];
        for (let i = 0; i < pagePromises.length; i += chunkSize) {
            chunkPromises.push(
                Promise.all(pagePromises.slice(i, i + chunkSize)).then((pages) => {
                    let jsonPages = []
                    for (const page of pages) {
                        jsonPages.push(JSON.parse(page))
                    }
                    addPages(jsonPages)
                    return jsonPages;
            }));
        }
        return Promise.all(chunkPromises)
    }

  function fetchNextPage(deferLoading) {
      const params = new URLSearchParams();

      for (const key in query) {
        if (query[key]) params.append(key, query[key]);
      }

        return fetch(loadArticlesUrl.replace("1918", currentPage + 1) + "?" + params, { method: "GET", headers: headers, credentials: "same-origin"})
        .then(async (response) => {
          if (response.status != 200) {
            throw new Error(response)
          } else {
            setCurrentPage(currentPage + 1)
            return response.json()
          }})
        .then((json) => {
            const newPages = JSON.parse(json);

            if (!deferLoading && newPages.length === 0) {
              setAllPagesLoaded(true)
            } else if (!deferLoading && pkInPages(newPages[0].pk)) {
              setAllPagesLoaded(true)
            } else {
              if(deferLoading) {
                clearPages()
            }
              addPages(newPages)
            } 
            return newPages
        }).then((pages) => {
            if (!deferLoading) return fetchPageData(pages)
        })
    }

  useEffect(() => {
    if (isLoading) {
        fetchNextPage(deferLoading).then(() => {
            setLoading(false);
        });
    }
  }, [isLoading]);

  useEffect(() => {
    if (!deferLoading) {
        fetchPageData(currentPages.values())
    }
  }, [deferLoading])

  useEffect(() => {
    setLoading(true)
    setAllPagesLoaded(false)
    setCurrentPage(0)
    if (!deferLoading) {clearPages()}
  }, [query])

  let headers = {content_type: "application/json"}

  for (const key of Object.keys(requiredHeader)) {
      headers[key] = requiredHeader[key]
  }
  const handleClick = () => setLoading(true);

  
  return (
    <button
      className="stove-button more-articles-button"
      disabled={isLoading || allPagesLoaded}
      onClick={!(isLoading || allPagesLoaded) ? handleClick : null}
    >
      {isLoading ? 'Loading…' : (allPagesLoaded ? 'All pages loaded' : 'Click to load')}
    </button>
  );
}

export default MoreArticlesButton;