import styles from './AppLayout.module.css';

export function BuildVersion() {
  return __PERSONALHUB_BUILD_LABEL__ === null ? null :
    <footer className={styles.buildVersion} data-build-version>{__PERSONALHUB_BUILD_LABEL__}</footer>;
}
