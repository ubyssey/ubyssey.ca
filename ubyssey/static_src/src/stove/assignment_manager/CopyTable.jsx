import { useState } from "react";

import Skeleton from 'react-loading-skeleton'
import 'react-loading-skeleton/dist/skeleton.css'

import MoreArticlesButton, {ORDER, QUERY_TYPE} from "./MoreArticlesButton.jsx";

import { PrintOutline, CloudUploadOutline } from "react-ionicons";

import {updateArticleStatus, updateAuthors, updatePlannedPrintPublish, updatePlannedWebPublish, updateSection} from "./remoteManagement.js";
import {storyTypeLabel} from "./StoryTypeSelect.jsx";
import BeatSelect from "./BeatSelect.jsx";
import {LinkOpenButton} from "./LinkInput.jsx";
import AuthorsSelect from "./AuthorSelect.jsx";
import STATUSES from './statuses.json'
import SectionSelect from "./SectionSelect.jsx";
import LabelledToggle from "./components/LabelledToggle.jsx";
import DateInput from "./DateInput.jsx";

function ArticleRow({page, updatePage}) {
    let hasStoryType = storyTypeLabel(page["story_form"]) != "[No label provided]";
    let isPrintEarliestPublishing = false
    if (page.planned_web_publish_date && page.planned_print_publish_date) {
      isPrintEarliestPublishing = page.planned_print_publish_date < page.planned_web_publish_date
      
    } else isPrintEarliestPublishing = page.planned_print_publish_date != null

    return <article className={`article-row article-row--copy article-status_${page.article_status}`}>
            <div className="article-row--copy__item article-row__top">
                <strong>
              <a className="slug-link" href={articleUrl.replace("1918", page.pk)}>
              {page["title"]}
              </a>
              </strong> 
              <div className="article-row__top--button-panel">
              <LinkOpenButton url={page.assignment_folder} className={"slug-cell--hyperlink-open"} iconSize={"18px"}/>
              </div>
              <div className={`slug-cell--story-type ${hasStoryType ? "slug-cell--story-type-active" : "slug-cell--story-type-empty"}`}>{hasStoryType ? storyTypeLabel(page["story_form"]) : ""}</div>
            </div>
            <div className="article-row--copy__item article-row__authors-copy"><AuthorsSelect 
              disabled = {page.live}
              currentAuthors={page.article_authors} 
              handleUpdateAuthors={(newAuthorList) => updateAuthors(page, newAuthorList, "copy_editor", updatePage)}
              authorType={"copy_editor"}
              isPublished={page.live}
              />
            </div>
            <div className="article-row--copy__item article-row__authors-backfield"><AuthorsSelect 
              disabled = {true}
              currentAuthors={page.article_authors} 
              handleUpdateAuthors={(newAuthorList) => updateAuthors(page, newAuthorList, "backfield_editor", updatePage)}
              authorType={"backfield_editor"}
              isPublished={page.live}
              />
            </div>
            <div className="article-row--copy__item article-row__section"><SectionSelect section={page.current_section} updateSection={(newSection) => updateSection(page, newSection, updatePage)} styleType={"edit-field"} disabled={true}/></div>
            <div className="article-row--copy__item article-row__planned-publish">
              <div className="copy-item__planned-publish-icon">
                {
                  isPrintEarliestPublishing 
                    ? <PrintOutline width="25px" />
                    : <CloudUploadOutline width="25px" />
                }
                
              </div>
              <DateInput
                date = {isPrintEarliestPublishing ? page.planned_print_publish_date : page.planned_web_publish_date}
                handleUpdateDate={(newDate) => isPrintEarliestPublishing ? updatePlannedPrintPublish(page, newDate, updatePage) : updatePlannedWebPublish(page, newDate, updatePage)}
                dateFormat="EE, MMM d"
              />



              </div>
            <div className="article-row--copy__item article-row__status-advancement">
              <StatusAdvancement page={page} updateStatus={(newStatus) => updateArticleStatus(page, newStatus, updatePage)} />
            </div>
    </article>
}

function StatusAdvancement({page, updateStatus}) {
  if (page.article_status == 4) {
    return <div className="status-advancement--container">
      <div onClick={() => updateStatus(STATUSES[3])} className='status-advancement--button status-advancement--return-edits-button'>Return</div>
      <div onClick={() => updateStatus(STATUSES[5])} className='status-advancement--button status-advancement--mark-ready-button'>Advance</div>
    </div>
  } 

  if (page.article_status == 5) {
    return <div className="status-advancement--label-container">
    <div className="status-advancement--label status-advancement--label-ready"> Copyedited </div>
    <div onClick={() => updateStatus(STATUSES[4])} className='status-advancement--button status-advancement--return-copy-button'>Return to copy</div>
    </div>
  }

  return <div className="status-advancement--label-container">
    <div className="status-advancement--label status-advancement--label-editing"> Backfield Editing </div>
    <div onClick={() => updateStatus(STATUSES[4])} className='status-advancement--button status-advancement--advance-copy-button'>Advance to copy</div>
  </div>
}



function ArticleList({allPages, updatePage}) {

  const rows = []
  
  for (const [id, page] of allPages) { // [id, page]
    rows.push(
      ArticleRow({updatePage: updatePage, page: page})
    )
  }

  if (rows.length == 0) return <div class="article-list"><Skeleton className={"article-list--skeleton"} height="1.5lh" width="82em"/><Skeleton className={"article-list--skeleton"} height="3lh" width="82em" count={10}/></div>

  return (
    <div class="article-list copy-table-list">
      {rows}
    </div>
  )
}

function QueryFilterPanel({isOnlyUserFilter, setOnlyUserFilter, isLoading, query, setQuery}) {
  return <div className="query-panel">
        <h4>FILTERING</h4>

        <div className="query-grouping">
      <LabelledToggle
        label={"TEMPORARILY BROKEN"}
        disabled={true}
        buttonText={"Assigned to me"}
        state={isOnlyUserFilter}
        setState={setOnlyUserFilter}
        // disabled={isLoading}
      />
  </div>
  </div>
}

const DEFAULT_QUERY = {
    [QUERY_TYPE.ORDER]: ORDER.LAST_MODIFIED,
    [QUERY_TYPE.INCLUDE_PUBLISHED]: "false",
    [QUERY_TYPE.ARTICLE_STATUS]: 4
}

export default function StoryTable({updatePage, clearPages, allPages, addPages}) {
  const [isOnlyUserFilter, setOnlyUserFilter] = useState(false);
  const [isLoading, setLoading] = useState(true);

  const [query, setQuery] = useState(DEFAULT_QUERY)
  

  return <><h1 className="story-table-title">Copy</h1>
        <QueryFilterPanel 
          isOnlyUserFilter={isOnlyUserFilter} 
          setOnlyUserFilter={setOnlyUserFilter}
          query={query}
          setQuery={setQuery}
          isLoading={isLoading}/>
        <ArticleList allPages={allPages} 
          updatePage={updatePage}/>
        <MoreArticlesButton 
          addPages={addPages} 
          clearPages={clearPages}
          pkInPages={(pk) => allPages.get(pk) != undefined } 
          query={query}
          isLoading={isLoading}
          setLoading={setLoading}
          currentPages={allPages}/>
        </>
}