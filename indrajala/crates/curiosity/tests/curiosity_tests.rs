use indrajala_curiosity::{
    CuriosityDaemon, CuriosityStorage, GapDetector, QuestionFormulator, Researcher, Synthesizer,
};

#[tokio::test]
async fn test_curiosity_complete_research_pipeline() {
    let gaps = GapDetector::identify_gaps();
    assert!(!gaps.is_empty());

    let gap = &gaps[0];
    let questions = QuestionFormulator::formulate(gap);
    assert!(!questions.is_empty());

    let findings = Researcher::research(&questions[0]).await;
    assert!(!findings.is_empty());

    let knowledge = Synthesizer::synthesize(&gap.id, &findings);
    assert!(knowledge.is_some());
    let k = knowledge.unwrap();
    assert_eq!(k.gap_id, gap.id);
    assert!(!k.key_facts.is_empty());
}

#[tokio::test]
async fn test_daemon_runs_research_cycles() {
    CuriosityStorage::clear();

    let daemon = CuriosityDaemon::new(true);
    let count = daemon.run_cycle().await;

    assert!(count > 0);
    let all_saved = CuriosityStorage::get_all();
    assert_eq!(all_saved.len(), count);
}
